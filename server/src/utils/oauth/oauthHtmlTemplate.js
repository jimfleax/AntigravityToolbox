import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let cachedBrandIconDataUri;

function getBrandIconDataUri() {
  if (cachedBrandIconDataUri !== undefined) {
    return cachedBrandIconDataUri;
  }
  const candidates = [
    path.resolve(__dirname, "../../../../client/dist/icon-192x192.png"),
    path.resolve(__dirname, "../../../../client/public/icon-192x192.png"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const b64 = fs.readFileSync(candidate).toString("base64");
        cachedBrandIconDataUri = `data:image/png;base64,${b64}`;
        return cachedBrandIconDataUri;
      }
    } catch {
      // Ignore read errors and try next candidate
    }
  }
  cachedBrandIconDataUri = null;
  return null;
}

function getFlowIconSvg(flow) {
  if (flow === "drive") {
    return `<svg width="16" height="16" viewBox="0 0 87.3 78" aria-hidden="true">
      <path d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
      <path d="M43.65 25L29.9 1.2C28.55 2 27.4 3.1 26.6 4.5L1.2 48.5A9.06 9.06 0 0 0 0 53h27.5z" fill="#00ac47"/>
      <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75L86.1 57.5c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z" fill="#ea4335"/>
      <path d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
      <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
      <path d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
    </svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3.01c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24Z"/>
    <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11Z"/>
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96Z"/>
  </svg>`;
}

function getStatusIconSvg(success) {
  if (success) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
      <polyline points="22 4 12 14.01 9 11.01"/>
    </svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
    <line x1="12" y1="8" x2="12" y2="12"/>
    <line x1="12" y1="16" x2="12.01" y2="16"/>
  </svg>`;
}

function getInitials(name, email) {
  const source = String(name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function renderElectronOAuthHtml({
  success,
  flow = "signin",
  title,
  heading,
  detail,
  user = null,
  errorCode = null,
  badgeText = null,
}) {
  const iconDataUri = getBrandIconDataUri();
  const faviconTag = iconDataUri
    ? `<link rel="icon" type="image/png" href="${iconDataUri}" />`
    : "";
  const brandLogo = iconDataUri
    ? `<img src="${iconDataUri}" alt="Antigravity Toolbox" class="brand-logo" />`
    : `<div class="brand-logo-fallback" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L4 20h4.2l1.6-3.6h4.4L15.8 20H20L12 3zm-1 10.2L12 10.8l1 2.4h-2z" fill="#1a73e8"/>
        </svg>
      </div>`;

  const resolvedBadgeText =
    badgeText ||
    (success
      ? flow === "drive"
        ? "Drive Connected"
        : "Sign-in Complete"
      : "Action Required");
  const flowLabel =
    flow === "drive" ? "Google Drive Integration" : "Google Account Sign-In";
  const flowIcon = getFlowIconSvg(flow);
  const statusIcon = getStatusIconSvg(success);

  const displayName = user?.name || user?.email || "";
  const displayEmail = user?.email || "";
  const initials = displayName
    ? escapeHtml(getInitials(user?.name, user?.email))
    : "";
  const scopeNote =
    flow === "drive"
      ? "App-folder backup &amp; restore access granted"
      : "Google account authenticated";

  const accountCardHtml =
    success && (displayName || displayEmail)
      ? `<div class="account-chip">
          <div class="avatar" aria-hidden="true">${initials}</div>
          <div class="account-meta">
            ${displayName ? `<div class="account-name">${escapeHtml(displayName)}</div>` : ""}
            ${displayEmail && displayEmail !== displayName ? `<div class="account-email">${escapeHtml(displayEmail)}</div>` : ""}
            <div class="account-scope">${scopeNote}</div>
          </div>
          <div class="flow-badge" title="${escapeHtml(flowLabel)}">${flowIcon}</div>
        </div>`
      : "";

  const errorBoxHtml = !success
    ? `${
        errorCode
          ? `<div class="error-box" role="alert">
              <span class="error-label">Error code</span>
              <code class="error-code">${escapeHtml(errorCode)}</code>
            </div>`
          : ""
      }
      <div class="next-step-hint">
        Return to <strong>Antigravity Toolbox</strong> and try again. You can close this browser tab at any time.
      </div>`
    : "";

  const bridgeBadgeIcon = success
    ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
    : `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Antigravity Toolbox</title>
  ${faviconTag}
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
    }
    :root {
      --canvas: #f5f8fe;
      --card: rgba(255, 255, 255, 0.96);
      --surface-subtle: #f5f8fe;
      --surface-hover: #edf3fe;
      --border-subtle: #d5e1f5;
      --border: #c2d4f0;
      --text-main: #202124;
      --text-muted: #5f6368;
      --accent-blue: #1a73e8;
      --accent-blue-surface: #e8f0fe;
      --accent-blue-border: #d2e3fc;
      --status-fg: ${success ? "#137333" : "#c5221f"};
      --status-bg: ${success ? "#e6f4ea" : "#fce8e6"};
      --status-border: ${success ? "#ceead6" : "#fad2cf"};
      --status-dot: ${success ? "#34a853" : "#ea4335"};
      --status-halo: ${success ? "rgba(52, 168, 83, 0.18)" : "rgba(234, 67, 53, 0.18)"};
      --ambient-secondary: ${success ? "rgba(52, 168, 83, 0.07)" : "rgba(234, 67, 53, 0.07)"};
    }
    @keyframes cardEnter {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      background-color: var(--canvas);
      background-image:
        radial-gradient(circle at 18% 18%, rgba(66, 133, 244, 0.10), transparent 46%),
        radial-gradient(circle at 82% 82%, var(--ambient-secondary), transparent 46%),
        radial-gradient(rgba(26, 115, 232, 0.06) 1px, transparent 1px);
      background-size: auto, auto, 24px 24px;
      color: var(--text-main);
      font-family: 'Product Sans', 'Open Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      position: relative;
      width: 100%;
      max-width: 456px;
      background: var(--card);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1px solid var(--border-subtle);
      border-radius: 20px;
      box-shadow: 0 4px 24px -4px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04);
      overflow: hidden;
      animation: cardEnter 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .accent-bar {
      height: 4px;
      width: 100%;
      background: linear-gradient(90deg, #4285f4 0%, #ea4335 33%, #fbbc05 66%, #34a853 100%);
    }
    .card-body {
      padding: 32px 30px 26px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    .brand-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      margin-bottom: 20px;
    }
    .connection-bridge {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }
    .bridge-tile {
      width: 46px;
      height: 46px;
      border-radius: 13px;
      background: #ffffff;
      border: 1px solid var(--border-subtle);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .brand-logo {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .brand-logo-fallback {
      width: 100%;
      height: 100%;
      background: var(--accent-blue-surface);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .bridge-tile svg {
      width: 22px;
      height: 22px;
    }
    .bridge-connector {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .bridge-line {
      width: 14px;
      height: 2px;
      border-radius: 9999px;
      background: var(--border);
    }
    .bridge-node {
      width: 22px;
      height: 22px;
      border-radius: 9999px;
      background: var(--status-bg);
      border: 1px solid var(--status-border);
      color: var(--status-fg);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 0 3px var(--status-halo);
    }
    .brand-wordmark {
      font-size: 18px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text-main);
      line-height: 1.2;
    }
    .brand-wordmark-accent {
      color: var(--accent-blue);
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      color: var(--status-fg);
      background: var(--status-bg);
      border: 1px solid var(--status-border);
      margin-bottom: 14px;
    }
    .status-pill svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-main);
      line-height: 1.3;
    }
    .detail {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--text-muted);
      max-width: 372px;
    }
    .account-chip {
      width: 100%;
      margin-top: 22px;
      padding: 13px 15px;
      border-radius: 14px;
      background: var(--surface-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      gap: 12px;
      text-align: left;
    }
    .avatar {
      width: 38px;
      height: 38px;
      border-radius: 9999px;
      background: var(--accent-blue-surface);
      border: 1.5px solid var(--accent-blue-border);
      color: var(--accent-blue);
      font-size: 13px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .account-meta {
      min-width: 0;
      flex: 1;
    }
    .account-name {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-main);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .account-email {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 1px;
    }
    .account-scope {
      margin-top: 3px;
      font-size: 11.5px;
      color: #137333;
      font-weight: 600;
    }
    .flow-badge {
      width: 30px;
      height: 30px;
      border-radius: 9px;
      background: #ffffff;
      border: 1px solid var(--border-subtle);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .error-box {
      width: 100%;
      margin-top: 20px;
      padding: 11px 14px;
      border-radius: 12px;
      background: var(--status-bg);
      border: 1px solid var(--status-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      text-align: left;
    }
    .error-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--status-fg);
    }
    .error-code {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: var(--status-fg);
      background: rgba(255, 255, 255, 0.8);
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid var(--status-border);
      word-break: break-all;
    }
    .next-step-hint {
      width: 100%;
      margin-top: 12px;
      padding: 11px 14px;
      border-radius: 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--border-subtle);
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--text-muted);
      text-align: left;
    }
    .next-step-hint strong {
      color: var(--text-main);
      font-weight: 600;
    }
    .footer-note {
      width: 100%;
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .footer-dot {
      width: 7px;
      height: 7px;
      border-radius: 9999px;
      background: var(--status-dot);
      box-shadow: 0 0 0 3px var(--status-halo);
      flex-shrink: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .card {
        animation: none;
      }
    }
    @media (max-width: 480px) {
      .card-body {
        padding: 26px 20px 22px;
      }
      h1 {
        font-size: 18px;
      }
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="accent-bar" aria-hidden="true"></div>
    <div class="card-body">
      <div class="brand-header">
        <div class="connection-bridge" aria-hidden="true">
          <div class="bridge-tile">${brandLogo}</div>
          <div class="bridge-connector">
            <span class="bridge-line"></span>
            <span class="bridge-node">${bridgeBadgeIcon}</span>
            <span class="bridge-line"></span>
          </div>
          <div class="bridge-tile">${flowIcon}</div>
        </div>
        <div class="brand-wordmark">
          Antigravity <span class="brand-wordmark-accent">Toolbox</span>
        </div>
      </div>

      <div class="status-pill" role="${success ? "status" : "alert"}">
        ${statusIcon}
        <span>${escapeHtml(resolvedBadgeText)}</span>
      </div>

      <h1>${escapeHtml(heading)}</h1>
      <p class="detail">${escapeHtml(detail)}</p>

      ${accountCardHtml}
      ${errorBoxHtml}

      <div class="footer-note">
        <span class="footer-dot" aria-hidden="true"></span>
        <span>${escapeHtml(flowLabel)} &middot; Safe to close this tab</span>
      </div>
    </div>
  </main>
</body>
</html>`;
}
