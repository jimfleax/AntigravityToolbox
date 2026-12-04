export const LEGAL_META = Object.freeze({
  appName: "Antigravity Toolbox",
  version: "1.0.0",
  effectiveDate: "December 5, 2026",
  lastUpdated: "December 5, 2026",
  developerName: "Reetabrata Bhandari",
  developerHandle: "@jimfleax",
  contactEmail: "reetabrata.bhandari@gmail.com",
  repoUrl: "https://github.com/jimfleax/AntigravityToolbox",
  issuesUrl: "https://github.com/jimfleax/AntigravityToolbox/issues",
  licenseUrl: "https://opensource.org/licenses/MIT",
  portfolioUrl: "https://jimfleax.in",
  googleLimitedUseUrl:
    "https://developers.google.com/terms/api-services-user-data-policy",
  googlePermissionsUrl: "https://myaccount.google.com/permissions",
});

export const PRIVACY_AT_A_GLANCE = [
  {
    label: "Showcase Telemetry",
    value: "0 Trackers",
    detail:
      "No analytics scripts, ad pixels, or tracking cookies on this site.",
    accent: "green",
  },
  {
    label: "Hub Architecture",
    value: "127.0.0.1",
    detail:
      "Backend binds strictly to loopback; no developer-hosted cloud server exists.",
    accent: "blue",
  },
  {
    label: "Google Drive Scope",
    value: "drive.file",
    detail:
      "Optional backup accesses only the folder and bundles created by the app.",
    accent: "purple",
  },
  {
    label: "Backup Cipher",
    value: "AES-256-GCM",
    detail:
      "Optional passphrase encryption runs locally with a 64-byte scrypt salt before upload.",
    accent: "amber",
  },
];

export const PRIVACY_DATA_MATRIX = [
  {
    surface: "Public Showcase Website",
    dataAccessed: "No personal user data collected; standard HTTP font request to Google Fonts CDN (Open Sans & JetBrains Mono).",
    storageLocation: "None (zero cookies, zero localStorage, zero backend database).",
    transmission: "Browser fetches static assets, optional fonts, or user-initiated GitHub / installer downloads.",
  },
  {
    surface: "Local Hub & CLI (antigravity-hub)",
    dataAccessed: "Local Antigravity sessions, SQLite FTS5 indexes, transcripts, artifacts, skills, workspace URIs, and loopback Language Server quota status.",
    storageLocation: "Local filesystem (~/.gemini/) and hub.db; UI preferences in browser localStorage (agy_settings).",
    transmission: "Stays 100% on your device; served only over loopback (127.0.0.1).",
  },
  {
    surface: "Optional Google OAuth Sign-In",
    dataAccessed: "Google user ID (sub), email address, display name, and profile picture URL via openid, email, and profile scopes.",
    storageLocation: "Local users and sessions tables in ~/.gemini/antigravity-hub/hub.db; HttpOnly loopback session cookie (agy_session).",
    transmission: "Direct HTTPS PKCE token exchange between your machine and Google OAuth endpoints.",
  },
  {
    surface: "Optional Google Drive Backup",
    dataAccessed: "App-created folder ('Antigravity Toolbox'), backup archives (.tar.gz / .tar.gz.enc), snapshot manifests, and Drive storage quota.",
    storageLocation: "Encrypted OAuth refresh token in hub.db (drive_refresh_token_enc) protected by Electron safeStorage or 0600 master.key.",
    transmission: "Direct HTTPS upload/download between your machine and Google Drive API.",
  },
];

export const PRIVACY_SECTIONS = [
  {
    id: "scope-and-controller",
    number: "1",
    title: "Scope and Data Controller",
    paragraphs: [
      "This Privacy Policy applies to the Antigravity Toolbox public showcase website and the Antigravity Toolbox software (desktop Electron application, antigravity-hub CLI, local backend server, and web dashboard), maintained by Reetabrata Bhandari (@jimfleax).",
      "Because Antigravity Toolbox is open-source software released under the MIT License, every local file read, database write, and outbound network request is inspectable in the public repository.",
    ],
    codeBadges: [
      "https://github.com/jimfleax/AntigravityToolbox",
      "reetabrata.bhandari@gmail.com",
    ],
  },
  {
    id: "showcase-website",
    number: "2",
    title: "Data on the Public Showcase Website",
    paragraphs: [
      "The public showcase website is a static single-page application. It sets zero cookies, writes zero localStorage or sessionStorage keys, runs zero analytics or crash-reporting SDKs, and includes no contact or sign-up forms.",
      "When your browser loads the showcase page, it connects to Google Fonts (fonts.googleapis.com and fonts.gstatic.com) to retrieve Open Sans and JetBrains Mono stylesheets and font files; Product Sans is self-hosted under /fonts/product-sans/. Standard HTTP requests to Google Fonts or to GitHub Releases transmit your IP address and user-agent string to those third-party providers under their respective privacy policies.",
    ],
    bullets: [
      "Zero first-party or third-party tracking cookies on the showcase site.",
      "Zero behavioral telemetry, fingerprinting, or advertising beacons.",
      "Installer packages on GitHub Releases and repository links are fetched only when you click to download or open them.",
    ],
  },
  {
    id: "local-application-data",
    number: "3",
    title: "Local-First Application Data Processed On-Device",
    paragraphs: [
      "Antigravity Toolbox runs an embedded Express server bound exclusively to the loopback interface (127.0.0.1) and blocks mutating cross-origin requests from non-loopback origins. All indexing, full-text search, transcript rendering, and artifact previews happen locally on your workstation.",
      "By reading your configured Antigravity storage root (defaulting to ~/.gemini, or overridden via ANTIGRAVITY_DATA_DIR, GEMINI_CLI_HOME, or GEMINI_HOME), the application indexes and displays local files you already own without transmitting them to the developer.",
    ],
    bullets: [
      "Conversations & Transcripts: Reads conversation_summaries.db, trajectory .db/.pb files, annotations/*.pbtxt, implicit/*.pb, and transcript.jsonl / transcript_full.jsonl logs.",
      "Workspaces, Artifacts & Skills: Reads projects.json, brain/ artifacts and scratch files, presence/*.lock status files, and local skill folders.",
      "IDE & Language Server Quota: Reads local Antigravity IDE state.vscdb and queries the local Language Server over loopback Connect-RPC (GetUserStatus), caching normalized quota snapshots in hub.db (usage_snapshots).",
      "UI Preferences: Stores non-sensitive interface preferences (default landing route, page size, polling interval, expansion toggles, animation setting) in browser localStorage under the agy_settings key.",
    ],
    codeBadges: [
      "~/.gemini/antigravity-hub/hub.db",
      "agy_settings",
      "127.0.0.1",
    ],
  },
  {
    id: "google-oauth-and-drive",
    number: "4",
    title: "Google OAuth Sign-In and Google Drive API Data",
    paragraphs: [
      "Google account sign-in and Google Drive cloud backup are optional features configured with OAuth 2.0 + PKCE (S256). The developer operates no central authentication proxy or remote database: authorization codes and API payloads travel directly between your device and Google endpoints.",
      "During Sign-In, the app requests openid, email, and profile scopes to retrieve your Google subject ID (sub), email address, display name, and profile picture URL from Google's userinfo endpoint. That profile metadata is saved locally in the users and sessions tables of hub.db to associate backups with your account.",
      "When you explicitly connect Google Drive for backup and restore, the app requests only the narrow drive.file scope. This restricts access to the single 'Antigravity Toolbox' folder and archive files created by the app—it never requests permission to read, list, or modify unrelated files in your Google Drive.",
    ],
    bullets: [
      "Loopback Session Cookies: Local web and Electron sessions use HttpOnly, SameSite=Lax cookies—agy_session (30-day JWT signed locally) plus short-lived 5-minute OAuth CSRF cookies (agy_oauth_state, agy_integration_state) cleared on callback completion.",
      "Encrypted Refresh Token: Your Google Drive refresh token is encrypted at rest in hub.db (drive_refresh_token_enc) and decrypted only when executing Drive status checks, backups, restores, or revocation.",
      "No Developer Access: Reetabrata Bhandari never receives your OAuth tokens, Google profile data, Drive files, or conversation transcripts.",
    ],
    codeBadges: [
      "openid email profile",
      "https://www.googleapis.com/auth/drive.file",
      "agy_session",
    ],
  },
  {
    id: "google-limited-use",
    number: "5",
    title: "Google API Services User Data Policy (Limited Use)",
    callout: {
      tone: "blue",
      title: "Mandatory Google API Limited Use Disclosure",
      body: "Antigravity Toolbox's use and transfer of information received from Google APIs to any other app will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
    },
    paragraphs: [
      "Specifically, data obtained through Google OAuth and the Google Drive API is used exclusively to authenticate your local session and back up or restore your own Antigravity conversations, artifacts, and skills inside your personal Google Drive.",
    ],
    bullets: [
      "We do not sell, rent, lease, or transfer Google user data to third parties, data brokers, or advertisers.",
      "We do not allow humans to read your Google Drive backups or OAuth profile data—the software runs wholly on your hardware.",
      "We never use Google user data or workspace content to develop, improve, or train generalized AI or machine learning models.",
    ],
  },
  {
    id: "security-and-encryption",
    number: "6",
    title: "Local Key Custody and Zero-Knowledge Encryption",
    paragraphs: [
      "Sensitive credentials stored in hub.db—including Google Drive refresh tokens, PKCE code verifiers, temporary Electron auth tokens, and optional remembered backup passphrases—are encrypted using AES-256-GCM with a random 64-byte scrypt salt and 16-byte initialization vector.",
      "Master key custody follows strict local precedence: (1) HUB_ENCRYPTION_KEY environment variable if explicitly provided, (2) Electron OS-backed safeStorage (secrets.safe), or (3) a local 0600-permission keyfile (master.key). Symlinked or world-readable keyfiles are rejected fail-closed.",
      "When you enable encrypted cloud backups, each archive (.tar.gz.enc) is compressed and encrypted locally with AES-256-GCM using your passphrase before a single byte leaves your machine. Only a canary ciphertext (encryption_key_check) is saved locally to detect wrong passphrases without storing the passphrase in plaintext.",
    ],
    codeBadges: [
      "AES-256-GCM",
      "64B scrypt salt",
      "secrets.safe / master.key",
    ],
  },
  {
    id: "sharing-and-third-parties",
    number: "7",
    title: "Data Sharing and Third-Party Services",
    paragraphs: [
      "Antigravity Toolbox shares zero personal data with the developer or third-party marketing/analytics vendors. Outbound network communication occurs only with services you directly invoke or load:",
    ],
    bullets: [
      "Google LLC (accounts.google.com, oauth2.googleapis.com, www.googleapis.com): Only when you sign in or use Google Drive sync; also Google Fonts on the showcase site.",
      "GitHub (github.com): Only when you follow source links, issue links, or release links.",
      "Log Redaction: Server error handling applies secret redaction to strip Bearer tokens, client secrets, refresh tokens, and PKCE verifiers from error logs.",
    ],
  },
  {
    id: "retention-and-deletion",
    number: "8",
    title: "Data Retention, Revocation, and Deletion",
    paragraphs: [
      "Because all local indexes, session records, and OAuth credentials reside on your own device and backups reside in your own Google Drive, you control retention and deletion directly without submitting a takedown request.",
    ],
    bullets: [
      "Disconnect & Revoke Google Drive: Use the Disconnect action in Sync Settings (which calls Google's token revocation endpoint and clears drive_refresh_token_enc and drive_folder_id locally) or revoke access anytime at https://myaccount.google.com/permissions.",
      "Sign Out & Session Expiry: Signing out deletes your session row from hub.db and clears agy_session. Local sessions expire automatically after 30 days; pending OAuth transactions expire after 5 minutes and are swept after 1 hour.",
      "Full Local Removal: Delete ~/.gemini/antigravity-hub/ (hub.db, master.key, secrets.safe, rollback/, staging/) and clear browser localStorage (agy_settings) to erase all hub state. Rollback directories are also automatically pruned by configurable retention rules (default 7 days / last 5 snapshots).",
    ],
  },
  {
    id: "childrens-privacy",
    number: "9",
    title: "Children's Privacy",
    paragraphs: [
      "Antigravity Toolbox is a developer utility and is not directed to individuals under the age of 13 (or the minimum age of digital consent in your jurisdiction). We do not knowingly collect personal information from children.",
    ],
  },
  {
    id: "policy-updates",
    number: "10",
    title: "Changes to This Privacy Policy",
    paragraphs: [
      "We may update this Privacy Policy to reflect new software capabilities, OAuth scope changes, or legal requirements. Updates will be published on this page with a revised 'Last Updated' date and recorded in the GitHub repository history.",
    ],
  },
  {
    id: "contact",
    number: "11",
    title: "Contact Information",
    paragraphs: [
      "Questions, security reports, or privacy inquiries regarding Antigravity Toolbox may be sent directly to the maintainer:",
    ],
    bullets: [
      "Maintainer: Reetabrata Bhandari (@jimfleax)",
      "Email: reetabrata.bhandari@gmail.com",
      "GitHub Issues: https://github.com/jimfleax/AntigravityToolbox/issues",
    ],
  },
];

export const TERMS_AT_A_GLANCE = [
  {
    label: "Source License",
    value: "MIT License",
    detail:
      "Free to inspect, fork, modify, and redistribute under MIT terms.",
    accent: "blue",
  },
  {
    label: "Warranty Status",
    value: "AS IS",
    detail:
      "Provided without express or implied warranties, per the MIT License.",
    accent: "amber",
  },
  {
    label: "Passphrase Custody",
    value: "User-Owned",
    detail:
      "Zero-knowledge backup passphrases cannot be reset or recovered by the author.",
    accent: "purple",
  },
  {
    label: "Cloud Integration",
    value: "Opt-In",
    detail:
      "Google OAuth and Google Drive backup are optional and governed by Google's terms.",
    accent: "green",
  },
];

export const TERMS_SECTIONS = [
  {
    id: "acceptance",
    number: "1",
    title: "Acceptance of Terms",
    paragraphs: [
      "These Terms and Conditions ('Terms') govern your access to the Antigravity Toolbox public showcase website and your download, installation, and use of the Antigravity Toolbox desktop application, CLI (antigravity-hub), and companion web dashboard (collectively, the 'Software'), maintained by Reetabrata Bhandari (@jimfleax).",
      "By accessing the showcase website or downloading, installing, or executing the Software, you agree to be bound by these Terms. If you do not agree with any provision, discontinue use of the Software and website.",
    ],
  },
  {
    id: "mit-license",
    number: "2",
    title: "Open-Source MIT License and Precedence",
    paragraphs: [
      "The Antigravity Toolbox source code is open-source software licensed under the MIT License (Copyright © 2026 Antigravity Team / Reetabrata Bhandari).",
      "Nothing in these Terms limits, restricts, or alters your rights under the MIT License to use, copy, modify, merge, publish, distribute, sublicense, or sell copies of the Software source code. If a direct conflict exists between these Terms and the MIT License regarding source code rights, the MIT License governs those source-code actions.",
    ],
    codeBadges: ["MIT License", "Version 1.0.0"],
  },
  {
    id: "permitted-use",
    number: "3",
    title: "Permitted Use of Official Binaries and Website",
    paragraphs: [
      "Subject to these Terms and the MIT License, you are granted a worldwide, royalty-free, non-exclusive license to download and run official desktop builds (Linux AppImage/.deb/.rpm/.tar.gz, macOS .zip, Windows .exe/.zip) and CLI packages for personal, educational, or commercial developer workflows.",
    ],
    bullets: [
      "You may inspect and audit all files packaged in official releases or build binaries directly from source.",
      "You may use the showcase website to review documentation and download release packages.",
    ],
  },
  {
    id: "user-responsibilities",
    number: "4",
    title: "User Responsibilities and Acceptable Use",
    paragraphs: [
      "Because Antigravity Toolbox executes directly on your workstation with filesystem access to your ~/.gemini workspace directories, you remain solely responsible for how you operate the Software and manage your local files.",
    ],
    bullets: [
      "Passphrase Responsibility: If you enable AES-256-GCM encryption for Google Drive backups without opting into local passphrase storage, your passphrase never leaves your device. Lost or forgotten passphrases render encrypted .tar.gz.enc backups permanently unrecoverable.",
      "Destructive Actions: Features such as cascade conversation deletion, storage cleanup, and snapshot restoration with conflict policies modify or delete local files on your machine. Verify backups and restore previews before confirming destructive operations.",
      "Prohibited Conduct: Do not redistribute modified or trojanized binaries misrepresented as official releases from @jimfleax, do not use the Software for unlawful activities, and do not attempt to abuse OAuth client credentials.",
    ],
  },
  {
    id: "third-party-services",
    number: "5",
    title: "Google Account and Third-Party Dependencies",
    paragraphs: [
      "Optional cloud features connect directly to Google OAuth 2.0 and Google Drive APIs. Your use of Google services—including storage quotas, account availability, and API limits—is governed by Google's Terms of Service and Privacy Policy.",
      "Antigravity Toolbox also depends on local storage formats produced by Google Antigravity IDE/CLI and bundles third-party open-source packages (including Electron, Node.js, React, Express, and SQLite) subject to their respective open-source licenses.",
    ],
  },
  {
    id: "intellectual-property",
    number: "6",
    title: "Intellectual Property and Trademarks",
    paragraphs: [
      "All original Antigravity Toolbox source code is made available under the MIT License. All data indexed from your local machine—including conversations, transcripts, artifacts, and skills—remains 100% yours.",
      "Google, Google Drive, Google Fonts, Antigravity, Linux, macOS, Windows, and GitHub are trademarks or registered trademarks of their respective owners. Antigravity Toolbox is an independent open-source utility and is not officially endorsed by or affiliated with Google LLC.",
    ],
  },
  {
    id: "updates-and-availability",
    number: "7",
    title: "Updates, Changes, and Availability",
    paragraphs: [
      "We may release updates, bug fixes, or schema changes to Antigravity Toolbox, or modify or discontinue the showcase website or specific integrations (such as built-in OAuth configuration), at any time without prior notice.",
    ],
  },
  {
    id: "warranty-disclaimer",
    number: "8",
    title: "Disclaimer of Warranties (\"AS IS\")",
    callout: {
      tone: "amber",
      title: "MIT License Warranty Disclaimer",
      body: "THE SOFTWARE AND SHOWCASE WEBSITE ARE PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.",
    },
    paragraphs: [
      "No oral or written information provided in documentation, GitHub issues, or showcase previews creates any warranty regarding uptime, compatibility with future Antigravity IDE/CLI releases, or fitness for mission-critical archival.",
    ],
  },
  {
    id: "limitation-of-liability",
    number: "9",
    title: "Limitation of Liability",
    paragraphs: [
      "IN NO EVENT SHALL THE AUTHORS, MAINTAINERS (INCLUDING REETABRATA BHANDARI), OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES, OR OTHER LIABILITY—WHETHER IN AN ACTION OF CONTRACT, TORT, OR OTHERWISE—ARISING FROM, OUT OF, OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.",
      "Without limiting the foregoing, the maintainer is not liable for local data loss, corrupted SQLite trajectories, accidental cascade deletions, missed scheduled backups, Google Drive API outages, or unrecoverable encrypted backups resulting from a lost passphrase.",
    ],
  },
  {
    id: "indemnification",
    number: "10",
    title: "Indemnification",
    paragraphs: [
      "To the extent permitted by applicable law, you agree to indemnify and hold harmless the author and contributors from claims, damages, or expenses arising out of your misuse of the Software, violation of these Terms, or infringement of third-party rights.",
    ],
  },
  {
    id: "severability",
    number: "11",
    title: "Severability and Entire Agreement",
    paragraphs: [
      "If any provision of these Terms is held unenforceable under applicable law, that provision will be enforced to the maximum extent permissible and the remaining provisions will stay in full effect. Together with the MIT License and the Privacy Policy, these Terms constitute the entire agreement regarding your use of Antigravity Toolbox.",
    ],
  },
  {
    id: "changes-to-terms",
    number: "12",
    title: "Changes to These Terms",
    paragraphs: [
      "We may revise these Terms periodically. Updated versions take effect when posted on this page with an updated 'Last Updated' date. Continued use of the Software or showcase website after changes are posted constitutes acceptance of the revised Terms.",
    ],
  },
  {
    id: "contact",
    number: "13",
    title: "Contact Information",
    paragraphs: [
      "For licensing questions, legal notices, or support inquiries regarding these Terms and Conditions, contact:",
    ],
    bullets: [
      "Maintainer: Reetabrata Bhandari (@jimfleax)",
      "Email: reetabrata.bhandari@gmail.com",
      "Repository: https://github.com/jimfleax/AntigravityToolbox",
    ],
  },
];
