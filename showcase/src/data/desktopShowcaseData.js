export const SHOWCASE_USER = Object.freeze({
  name: "Jim Fleax",
  email: "admin@jimfleax.in",
  initials: "JF",
  driveConnected: true,
});

export const SHOWCASE_TODAY_LABEL = "Dec 5, 2026";
export const SHOWCASE_GREETING = "Good morning!";

export const HOME_KPI_CARDS = Object.freeze([
  {
    id: "sessions",
    title: "Total Sessions",
    value: 142,
    brandColor: "#4285F4",
    iconKey: "sessions",
  },
  {
    id: "locks",
    title: "Active Sessions",
    value: 2,
    brandColor: "#EA4335",
    iconKey: "locks",
  },
  {
    id: "turns",
    title: "Turn Steps",
    value: 2840,
    brandColor: "#d29d00",
    iconKey: "turns",
  },
  {
    id: "workspaces",
    title: "Workspaces",
    value: 9,
    brandColor: "#34A853",
    iconKey: "workspaces",
  },
]);

export const SHOWCASE_CONVERSATIONS = Object.freeze([
  {
    conversation_id: "7f3a91c4-8b21-4e9a-a2d1-0f8c9b4d1102",
    title: "Implement OAuth PKCE token refresh",
    first_user_prompt:
      "Add exponential backoff to the Google Drive OAuth refresh handler and log retry attempts cleanly without exposing tokens.",
    project_name: "antigravity-toolbox",
    step_count: 28,
    source: "ide",
    has_presence_lock: true,
    subagent_count: 2,
    time_ago: "2m ago",
  },
  {
    conversation_id: "4c18e2b0-9d42-49a7-8c01-334a91f0b2c8",
    title: "subagent · Schema migration audit",
    first_user_prompt:
      "Inspect SQLite FTS5 triggers for conversation_steps and verify WAL checkpoints recover cleanly after abrupt exit.",
    project_name: "antigravity-toolbox",
    step_count: 14,
    source: "cli",
    parent_id: "7f3a91c4-8b21-4e9a-a2d1-0f8c9b4d1102",
    subagent_count: 0,
    time_ago: "18m ago",
  },
  {
    conversation_id: "9a02d5e1-3e71-41f8-b8e3-91b7c2d4a509",
    title: "Optimize showcase scroll choreography",
    first_user_prompt:
      "Replace per-pixel scroll state churn with framer-motion MotionValues and pause offscreen aurora backgrounds.",
    project_name: "showcase-web",
    step_count: 19,
    source: "ide",
    subagent_count: 1,
    time_ago: "2h ago",
  },
  {
    conversation_id: "2d71b8a4-6f10-4c22-910a-e45b18c0f317",
    title: "Add AES-256-GCM snapshot verification",
    first_user_prompt:
      "Validate passphrase canary decryption before unpacking Drive backup archives and remap workspace paths on restore.",
    project_name: "sync-engine",
    step_count: 34,
    source: "cli",
    subagent_count: 0,
    time_ago: "1d ago",
  },
]);

export const ARTIFACT_CATEGORY_TABS = Object.freeze([
  { id: "all", label: "All Artifacts", count: 38, tone: "blue" },
  { id: "plan", label: "Plans & Specs", count: 12, tone: "purple" },
  { id: "document", label: "Markdown", count: 14, tone: "blue" },
  { id: "code", label: "Code", count: 7, tone: "green" },
  { id: "scratch", label: "Scratch", count: 3, tone: "amber" },
  { id: "image", label: "Images", count: 2, tone: "red" },
]);

export const SHOWCASE_ARTIFACTS = Object.freeze([
  {
    id: "art-1",
    name: "implementation_plan.md",
    category: "plan",
    badge: "Plan",
    requestFeedback: true,
    summary:
      "Step-by-step architecture for OAuth PKCE token refresh, encrypted Drive snapshots, and SQLite FTS5 indexing.",
    project_name: "antigravity-toolbox",
    conversation_title: "Implement OAuth PKCE...",
    time_ago: "2h ago",
    size: "4.2 KB",
    modified_date: "Dec 5, 2026",
  },
  {
    id: "art-2",
    name: "walkthrough.md",
    category: "document",
    badge: "MD",
    requestFeedback: false,
    summary:
      "Verification summary covering 19 showcase tests, Vite bundle budgets, and compositor frame audits.",
    project_name: "showcase-web",
    conversation_title: "Optimize showcase...",
    time_ago: "4h ago",
    size: "2.8 KB",
    modified_date: "Dec 5, 2026",
  },
  {
    id: "art-3",
    name: "fts5_indexer.sql",
    category: "code",
    badge: "Code",
    requestFeedback: false,
    summary:
      "Virtual FTS5 table definitions and incremental rebuild triggers for fast Cmd+K search.",
    project_name: "session-hub",
    conversation_title: "Schema migration audit",
    time_ago: "1d ago",
    size: "1.9 KB",
    modified_date: "Dec 4, 2026",
  },
]);

export const SKILL_SOURCE_TABS = Object.freeze([
  { id: "all", label: "All Skills", count: 18, tone: "blue" },
  { id: "user", label: "User Skills", count: 11, tone: "purple" },
  { id: "builtin", label: "Built-in Skills", count: 7, tone: "green" },
]);

export const SHOWCASE_SKILLS = Object.freeze([
  {
    name: "code-review-senior",
    source: "user",
    description:
      "Applies senior engineering standards covering DRY principles, type safety, error handling, and security.",
    updated: "Updated 2d ago",
  },
  {
    name: "test-driven-development",
    source: "user",
    description:
      "Enforces red-green-refactor cycle before writing implementation code so tests verify real behavior.",
    updated: "Updated 4d ago",
  },
  {
    name: "security-audit",
    source: "builtin",
    description:
      "Vulnerability review for codebases, APIs, services, CLI tools, and desktop IPC boundaries.",
    updated: "Updated 1w ago",
  },
  {
    name: "design-testing-strategy",
    source: "user",
    description:
      "Deterministic decision gates, schema contracts, and verification matrices before writing test suites.",
    updated: "Updated 5d ago",
  },
  {
    name: "frontend-design",
    source: "builtin",
    description:
      "Distinctive visual design direction, typography hierarchy, and refined component craft.",
    updated: "Updated 2w ago",
  },
  {
    name: "root-cause-tracing",
    source: "user",
    description:
      "Systematically traces execution bugs backward through call stacks to isolate the original trigger.",
    updated: "Updated 6d ago",
  },
]);

export const SHOWCASE_USAGE = Object.freeze({
  account: {
    name: "Jim Fleax",
    email: "admin@jimfleax.in",
    tierName: "Google AI Pro",
    pro: true,
    planName: "Pro Developer Tier",
    cycle: "Dec 1, 2026 -> Jan 1, 2027",
  },
  pools: [
    {
      id: "prompt",
      title: "Prompt Credits",
      pct: 84,
      available: "4,200",
      used: "800",
      total: "5,000",
      tone: "blue",
    },
    {
      id: "flow",
      title: "Flow Credits",
      pct: 72,
      available: "1,800",
      used: "700",
      total: "2,500",
      tone: "purple",
    },
    {
      id: "flex",
      title: "Flex Credits",
      pct: 95,
      available: "950",
      used: "50",
      total: "1,000",
      tone: "green",
    },
  ],
  models: [
    {
      id: "claude-sonnet-4-5",
      label: "Claude Sonnet 4.5",
      provider: "Anthropic",
      badge: "Recommended",
      badgeTone: "green",
      pct: 92,
      multiplier: "1x credits",
      reset: "Resets in 3h 18m",
      supportsImages: true,
      supportsThinking: true,
    },
    {
      id: "gemini-3-pro",
      label: "Gemini 3 Pro",
      provider: "Google",
      badge: "Recommended",
      badgeTone: "green",
      pct: 88,
      multiplier: "1x credits",
      reset: "Resets in 4h 05m",
      supportsImages: true,
      supportsThinking: true,
    },
    {
      id: "claude-opus-4-5",
      label: "Claude Opus 4.5",
      provider: "Anthropic",
      badge: "Premium",
      badgeTone: "purple",
      pct: 46,
      multiplier: "2x credits",
      reset: "Resets in 2h 40m",
      supportsImages: true,
      supportsThinking: true,
    },
    {
      id: "gemini-3-flash",
      label: "Gemini 3 Flash",
      provider: "Google",
      badge: "Fast",
      badgeTone: "blue",
      pct: 100,
      multiplier: "0.5x credits",
      reset: "Resets in 4h 50m",
      supportsImages: true,
      supportsThinking: false,
    },
  ],
});

export const SHOWCASE_SYNC = Object.freeze({
  email: "admin@jimfleax.in",
  quotaLabel: "Drive Quota: 2.4 GB of 15 GB used (16%)",
  quotaPct: 16,
  appBackupsLabel: "App backups: 148.6 MB · 12.6 GB free",
  inventorySummary: "142 chats · 38 artifacts · 11 skills · ~148.6 MB",
  scheduleLabel: "Daily",
  encryptionEnabled: true,
  latestSnapshot: {
    name: "antigravity-snapshot-2026-12-05.agbak",
    timestamp: "Today, 09:15 AM",
    size: "148.6 MB",
    items: "142 chats · 38 artifacts · 11 skills",
  },
});

export const SHOWCASE_SETTINGS = Object.freeze({
  detectedTerminal: "kitty",
  emulatorLabel: "Auto-detect (kitty)",
  resumeTemplate: "agy --conversation {id}",
  cwdPolicy: "Conversation Workspace (Git Project Root)",
  previewCommand: "kitty agy --conversation 7f3a91c4-8b21-4e9a",
});
