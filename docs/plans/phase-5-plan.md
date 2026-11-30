# Phase 5: Antigravity Modern Dashboard Frontend Implementation Plan

## Goal Description

Build a sleek, high-performance, fluidly animated web dashboard matching the official **Google Antigravity** visual design language (`#121317` surface, subtle glows, glassmorphism, Google Sans Flex / Inter typography, and micro-interactions). The dashboard consumes Phase 1–4 backend APIs to provide cross-project conversation discovery, instant search, dynamic greeting, recent chat collapses, detailed transcript inspection with tool execution cards and thinking traces, and quick session operations (Copy ID, Copy CLI Resume, Export, Delete, Launch).

---

## Architecture & Visual Standards

### Design System Tokens

- **Canvas Base**: `#121317` (Antigravity dark backdrop)
- **Elevated Card**: `#1a1c23` (surface) with `rgba(255, 255, 255, 0.08)` / `#2e3343` border
- **Hover Surface**: `#222530`
- **Active / Accent**: Google Blue `#3b82f6` & Gemini Gradient (`#3b82f6` -> `#8b5cf6` -> `#ec4899`)
- **Presence Active**: Emerald green `#10b981` (pulsing dot)
- **Warning**: Amber `#f59e0b`
- **Destructive**: Red `#ef4444`
- **Typography**: Google Sans Flex, Inter, Roboto; Monospace: JetBrains Mono / monospace

### Component Library Stack

- **Radix UI Primitives**: Accordion, Dialog, Dropdown Menu, Tooltip, Tabs, Slot
- **Styling**: Tailwind CSS v4, `clsx`, `tailwind-merge`, `class-variance-authority` (shadcn pattern)
- **Animation**: `framer-motion` (spring layout, fade-in, collapse toggles)
- **Data Fetching & State**: `@tanstack/react-query` v5
- **Routing**: `react-router-dom` v7
- **Markdown & Code**: `react-markdown`, `remark-gfm`, `prismjs`
- **Icons**: `lucide-react`

---

## Implementation Steps Breakdown

### Step 1: Base Configuration & Utilities

- `client/index.html`: Preconnect Google Sans & JetBrains Mono, set Antigravity favicon (`/antigravity-icon.png`) and title.
- `client/src/index.css`: Configure Antigravity CSS variables, custom dark scrollbar, typography defaults.
- `client/src/lib/utils.js`: `cn()` utility combining `clsx` and `tailwind-merge`.
- `client/src/lib/formatters.js`:
  - `getDynamicGreeting()`: "Good morning", "Good afternoon", "Good evening".
  - `formatRelativeTime(date)`: "10 mins ago", "2 hours ago", "Yesterday".
  - `formatDate(date)`: "Nov 12, 2026, 6:35 PM".
  - `formatDuration(ms)`: "4m 12s".

### Step 2: API Client Layer (`client/src/api/`)

- `client.js`: Generic fetch wrapper with JSON serialization, query parameter formatting, and custom `ApiError`.
- `conversations.js`: `fetchConversations(params)`, `fetchStats()`, `fetchConversation(id)`, `fetchTree(id)`.
- `projects.js`: `fetchProjects()`.
- `search.js`: `searchConversations(query)`.
- `transcript.js`: `fetchTranscript(id, { limit, offset, format })`, `fetchArtifacts(id)`.
- `operations.js`: `launchConversation(id)`, `deleteConversation(id, force)`, `getExportUrl(id, format)`.

### Step 3: UI Primitives (`client/src/components/ui/`)

- `button.jsx`: Radix Slot + CVA (default, secondary, outline, ghost, destructive, link, sizes).
- `input.jsx`: Dark theme input with focus ring.
- `badge.jsx`: Variant badges (default, secondary, outline, success, warning, destructive, purple).
- `card.jsx`: Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter.
- `dialog.jsx`: Radix Dialog primitives styled for dark glassmorphism.
- `dropdown-menu.jsx`: Radix Dropdown primitives with keyboard navigation.
- `tooltip.jsx`: Radix Tooltip with fast hover delays.
- `tabs.jsx`: Radix Tabs with indicator animations.
- `accordion.jsx`: Radix Accordion with smooth height transitions.
- `skeleton.jsx`: Shimmer placeholder for progressive loading.
- `toast.jsx`: Toast state container and trigger for quick action feedback.

### Step 4: Layout & Navigation (`client/src/components/layout/`)

- `Sidebar.jsx`:
  - Official Antigravity logo & title.
  - Nav links: `Home` (`/`), `Conversations` (`/conversations`), `Sync [Upcoming]` (`/sync`), `Settings [Upcoming]` (`/settings`).
  - Active route highlighting.
  - Active lock presence count chip.
- `Header.jsx`:
  - Search trigger bar (`Cmd+K` keyboard shortcut).
  - Quick stats chip (active running sessions).
- `AppLayout.jsx`: Combines Sidebar, Header, and `<Outlet />`.

### Step 5: Feature Pages

1. **HomePage (`/`)**:
   - Dynamic greeting header ("Good morning, Developer!") + current date.
   - 4 Mission Control KPI Cards: Total Conversations, Active Running Locks, Step Turns, Active Projects.
   - Hero Quick Search bar leading directly into results.
   - Recent Activity Feed (modified within last 7 days):
     - Displays max 5 items in initial view.
     - "View X more recent chats" spring toggle button using `framer-motion` to expand/collapse.
     - Action buttons: Copy ID, Copy CLI Resume (`agy --conversation <id>`), View Transcript.
2. **ConversationsPage (`/conversations`)**:
   - Sticky Filter Bar:
     - Text search input (debounced).
     - Project filter select (from `fetchProjects`).
     - Source pills (`All`, `CLI`, `IDE`).
     - Status select (`All`, `Completed`, `Active`, `Aborted`).
     - Nesting toggle (`All`, `Root`, `Subagents`).
     - Sort By (`Last Active`, `Turn Count`, `First Prompt Time`, `Title`) and Sort Order.
   - Conversation Card Feed:
     - Title, project badge, turn count, source badge, active lock green pulse.
     - First prompt preview snippet.
     - Subagents indicator if children present.
     - Actions: Copy ID, Copy CLI resume, Launch in CLI, Delete (triggers modal), View Transcript.
   - Pagination footer with page buttons and total counts.
3. **TranscriptPage (`/conversations/:id`)**:
   - Header: Back button (`← Back to Conversations`), title, project, timestamps, active presence indicator.
   - Action Bar: Copy ID, Copy CLI Resume, Open in CLI, Export dropdown (MD / JSON), Artifacts button, Delete.
   - Main Turn-by-Turn Stream:
     - User request bubble.
     - Thinking process accordion (collapsible with brain icon).
     - Tool call cards (tool name, status, input params, output toggle).
     - Assistant response rendered with `react-markdown` + `prismjs` syntax highlighting + Copy Code button.
   - Right-side Inspector Drawer (Tabs):
     - Artifacts Tab: Plans, markdown files, scratch files with quick preview modal.
     - Subagent Tree Tab: Child subagents with direct navigation.
   - Floating Navigation: Jump to Turn dropdown, top/bottom jump buttons.
4. **Modals & Overlays**:
   - `SearchModal.jsx`: Cmd+K modal with instant search and snippet `<mark>` highlights.
   - `DeleteModal.jsx`: Delete confirmation dialog with 409 conflict detection and Force Delete option.
   - `ArtifactPreviewModal.jsx`: Modal for viewing artifact markdown/code.
5. **Placeholder Pages**:
   - `SyncPage.jsx`: Future cloud & peer-to-peer sync preview.
   - `SettingsPage.jsx`: System settings and CLI path configuration.

### Step 6: App Entry & Routes

- `client/src/App.jsx`:
  - `QueryClientProvider` with sensible cache and retry defaults.
  - `BrowserRouter` with route tree: `/`, `/conversations`, `/conversations/:id`, `/sync`, `/settings`.

### Step 7: Verification & Contract Tests

- `server/tests/frontendApiContract.test.js`: Comprehensive contract test covering all 11 endpoints used by the frontend.
- `server/scripts/verify-frontend-contract.js`: AST/codebase scanner verifying all endpoints are wired into frontend components.
- Run `npm run build --prefix client` verifying clean production bundle.
- Run `npm test --prefix server` verifying all 129+ tests stay green.
