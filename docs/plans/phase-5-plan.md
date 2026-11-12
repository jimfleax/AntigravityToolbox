# Phase 5: Antigravity Modern Dashboard Frontend Implementation Plan

## Goal Description
Build a sleek, high-performance, fluidly animated web dashboard matching the official **Google Antigravity** visual design language (`#121317` surface, subtle glows, glassmorphism, Google Sans Flex / Inter typography, and micro-interactions). The dashboard will consume the Phase 1–4 backend APIs to provide cross-project conversation discovery, instant search, dynamic greeting, recent chat collapses, detailed transcript inspection with tool execution cards and thinking traces, and quick session operations (Copy ID, Copy CLI Resume, Export, Delete).

---

## User Review Required
> [!IMPORTANT]
> - **Theme & Color Palette**: Built around official Antigravity dark tokens: `#121317` (canvas base), `#1a1c23` (elevated cards), `#222530` (active/hover surfaces), `#2e3343` (borders), `#3b82f6` / `#6366f1` (accent glow), and `#10b981` (active presence pulse).
> - **Component Primitives**: Radix UI primitives (`@radix-ui/react-accordion`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-tooltip`, `@radix-ui/react-tabs`) styled with Tailwind CSS v4 and `class-variance-authority` (shadcn-compatible architecture).
> - **State & Animation**: `framer-motion` for spring transitions and collapsible animations; `@tanstack/react-query` for cached state management, background refetching, and progressive chunk loading; `react-router-dom` for client routing.

---

## Wireframes & Layout Architecture

### 1. Global Shell Wireframe
```
+---------------------------------------------------------------------------------------------------------+
| [A] ANTIGRAVITY CONVERSATIONS           [Search chats... ⌘K]                 [Active Locks: 515 ●] [v1.0] |
+-----------+---------------------------------------------------------------------------------------------+
|  NAV      | MAIN CONTENT VIEWPORT (Routed via React Router)                                             |
|           |                                                                                             |
| [Home]    |                                                                                             |
| [Convs]   |                                                                                             |
|           |                                                                                             |
| ---       |                                                                                             |
| [Sync] ⏳ |                                                                                             |
| [Settings]|                                                                                             |
|           |                                                                                             |
|           |                                                                                             |
| [Status]  |                                                                                             |
| Connected |                                                                                             |
+-----------+---------------------------------------------------------------------------------------------+
```

---

### 2. Home Dashboard (`/`) Wireframe
```
+---------------------------------------------------------------------------------------------------------+
| Good morning, Developer! 👋                                                        Fri, Nov 13, 02:11 AM |
| Here is your Antigravity agent activity across all workspaces.                                          |
+---------------------------------------------------------------------------------------------------------+
| [ STATS BANNER ]                                                                                        |
| +--------------------+ +--------------------+ +--------------------+ +--------------------------------+ |
| | 1,462 Total Chats  | | 515 Active Locks ● | | 24,180 Turn Steps  | | 43 Active Projects           | |
| | CLI: 1247 | IDE:215| | Running Sessions   | | Across All Agents  | | Auto-mapped from projects    | |
| +--------------------+ +--------------------+ +--------------------+ +--------------------------------+ |
+---------------------------------------------------------------------------------------------------------+
| [ HERO QUICK SEARCH ]                                                                                   |
| [ 🔍 Search 1,462 conversations by keyword, code, or project slug...                       [ Search ] ] |
+---------------------------------------------------------------------------------------------------------+
| RECENT ACTIVITY (Last 7 Days)                                                          [ View All (42) ] |
| +-----------------------------------------------------------------------------------------------------+ |
| | ⚡ Fixing Backend Test Suite Failures                                                    10 mins ago | |
| |    MetaSkills • 179 turns • CLI [agy] • Active Lock ●                                               | |
| |    "Executed Jest test suites for Express/Mongoose backend, diagnosed auth failures..."              | |
| |    [ Copy ID ] [ Copy agy Resume ] [ Open Transcript → ]                                           | |
| +-----------------------------------------------------------------------------------------------------+ |
| | ⚡ Initialize Antigravity Conversation Manager                                            1 hour ago | |
| |    AntigravityConversations • 42 turns • CLI [agy]                                                  | |
| |    "Set up the project and plan the implementation of the logic and backend..."                       | |
| |    [ Copy ID ] [ Copy agy Resume ] [ Open Transcript → ]                                           | |
| +-----------------------------------------------------------------------------------------------------+ |
| | ⚡ Check Current Git Branch                                                               2 days ago | |
| |    businessorbitcommunity • 15 turns • IDE [Antigravity]                                            | |
| +-----------------------------------------------------------------------------------------------------+ |
| ... (Showing 3 of 18 chats from this week)                                                              |
| [ ▼ View 15 More Recent Chats ]                                                                         |
+---------------------------------------------------------------------------------------------------------+
```

---

### 3. Conversations Explorer (`/conversations`) Wireframe
```
+---------------------------------------------------------------------------------------------------------+
| Conversations Explorer                                                  1,462 total sessions cataloged   |
+---------------------------------------------------------------------------------------------------------+
| [ STICKY FILTER TOOLBAR ]                                                                               |
| [ 🔍 Search titles & transcripts... ] [ Project: All Projects ▾ ] [ Source: (All) (CLI) (IDE) ]         |
| [ Status: All ▾ ] [ Sort: Last Active ▾ ] [ Order: Desc ▾ ] [ Nesting: (All) (Root Only) (Subagents) ]  |
+---------------------------------------------------------------------------------------------------------+
| CONVERSATION CARDS FEED                                                                                 |
|                                                                                                         |
| +-----------------------------------------------------------------------------------------------------+ |
| | ⚡ Fixing Backend Test Suite Failures                       [MetaSkills] [179 Turns] [CLI] [● Active]| |
| |    Workspace: /run/media/jimfleax/DEV/Projects/MetaSkills                         2026-11-12 18:35  | |
| |    Preview: Executing Jest test suites for Express/Mongoose backend, diagnosed auth failures...       | |
| |    -----------------------------------------------------------------------------------------------  | |
| |    Subagents: 3 children spawned (Verifier, Tester, Debugger)                                       | |
| |    Actions: [ 📋 Copy ID ] [ ⚡ agy --conversation ] [ 🗑️ Delete ]                 [ View Transcript → ]| |
| +-----------------------------------------------------------------------------------------------------+ |
|                                                                                                         |
| +-----------------------------------------------------------------------------------------------------+ |
| | ⚡ Initialize Antigravity Conversation Manager              [AntigravityConversations] [42 Turns]   | |
| |    Workspace: /run/media/jimfleax/DEV/Projects/AntigravityConversations           2026-11-12 19:40  | |
| |    Preview: Initialize a project in this directory. This project is a nodejs project...             | |
| |    Actions: [ 📋 Copy ID ] [ ⚡ agy --conversation ] [ 🗑️ Delete ]                 [ View Transcript → ]| |
| +-----------------------------------------------------------------------------------------------------+ |
|                                                                                                         |
| [ Pagination: Page 1 of 74  ( « Prev ) [1] [2] [3] ... [74] ( Next » ) ]                                |
+---------------------------------------------------------------------------------------------------------+
```

---

### 4. Transcript Viewer (`/conversations/:id`) Wireframe
```
+---------------------------------------------------------------------------------------------------------+
| [ ← Back to Conversations ]   Fixing Backend Test Suite Failures                   [● Active Presence]  |
| Project: MetaSkills • 179 Turns • CLI • Last active: 2026-11-12 18:35:44                                |
| Actions: [ 📋 Copy ID ] [ ⚡ agy Resume ] [ 💾 Export ▾ (MD/JSON) ] [ 📁 Artifacts (3) ] [ 🗑️ Delete ]  |
+------------------------------------------------------------------------------------+--------------------+
| TRANSCRIPT STREAM                                                                  | RIGHT DRAWER       |
|                                                                                    | (Tabs: Artifacts / |
| [TURN 1: USER REQUEST]                                              18:00:10       |  Subagent Tree)    |
| +--------------------------------------------------------------------------------+ |                    |
| | Run backend test suite with coverage and fix all failing controller tests.     | | [ Artifacts (3) ]  |
| +--------------------------------------------------------------------------------+ | • PLAN.md          |
|                                                                                    | • auth-fix.js      |
| [TURN 2: ASSISTANT RESPONSE]                                        18:00:15       | • test-report.md   |
| +--------------------------------------------------------------------------------+ |                    |
| | 🧠 Thinking Process (4.2s)                                              [ ▼ ]  | | [ Subagents (2) ]  |
| |    +-------------------------------------------------------------------------+ | | └─ conv-test-1    |
| |    | Checking backend test configuration in package.json...                  | | |    └─ conv-fix-2   |
| |    | Found 3 failing tests in auth.controller.test.js.                       | | |                    |
| |    +-------------------------------------------------------------------------+ | | Quick Actions:   |
| |                                                                                | | [ Terminal Launch]|
| | I ran the backend test suite and identified 3 failing controller test cases.   | | [ Raw JSONL ]    |
| | Here is the root cause diagnosis:                                              | |                    |
| |                                                                                | |                    |
| | 🔧 Tool Executed: run_command                                           [ ▼ ]  | |                    |
| |    Command: `npm test --prefix backend`                                        | |                    |
| |    Output:  `FAIL src/controllers/auth.test.js > token expiry test failed`     | |                    |
| |                                                                                | |                    |
| | ```javascript                                                                  | |                    |
| | // Fixed token validation logic                                                | |                    |
| | const isValid = token && token.exp > Date.now() / 1000;                        | |                    |
| | ```                                                                            | |                    |
| +--------------------------------------------------------------------------------+ |                    |
+------------------------------------------------------------------------------------+--------------------+
```

---

## Proposed Changes & File Architecture

### 1. Dependencies to Install (`client/`)
```bash
cd client && npm install \
  react-router-dom@^7.2.0 \
  @tanstack/react-query@^5.66.0 \
  framer-motion@^12.4.2 \
  @radix-ui/react-accordion@^1.2.3 \
  @radix-ui/react-dialog@^1.1.6 \
  @radix-ui/react-dropdown-menu@^2.1.6 \
  @radix-ui/react-tooltip@^1.1.8 \
  @radix-ui/react-tabs@^1.1.3 \
  @radix-ui/react-slot@^1.1.2 \
  class-variance-authority@^0.7.1 \
  clsx@^2.1.1 \
  tailwind-merge@^3.0.1 \
  prismjs@^1.29.0 \
  canvas-confetti@^1.9.4
```

### 2. Frontend Source Files Structure
```
client/src/
├── index.css                     # Tailwind v4 import + Antigravity design tokens
├── main.jsx                      # App root with QueryClientProvider & BrowserRouter
├── App.jsx                       # Main shell layout (Sidebar + Header + Outlet)
├── lib/
│   ├── utils.js                  # cn() helper for Tailwind merge & clsx
│   └── formatters.js             # Date formatters, time greetings, slug helpers
├── api/
│   ├── client.js                 # Unified fetch wrapper with error handling
│   ├── conversations.js          # listConversations, getStats, getTree, getDetails
│   ├── search.js                 # searchConversations FTS query
│   ├── transcript.js             # getTranscript, getArtifacts
│   └── operations.js             # launchTerminal, deleteConversation, exportConversation
├── components/
│   ├── ui/                       # Radix UI + Shadcn primitives
│   │   ├── button.jsx
│   │   ├── badge.jsx
│   │   ├── input.jsx
│   │   ├── card.jsx
│   │   ├── dialog.jsx
│   │   ├── dropdown-menu.jsx
│   │   ├── tooltip.jsx
│   │   ├── accordion.jsx
│   │   └── tabs.jsx
│   ├── layout/
│   │   ├── Sidebar.jsx           # Animated left navigation panel with Antigravity logo
│   │   └── Header.jsx            # Top navbar with search trigger & presence status
│   ├── home/
│   │   ├── GreetingBanner.jsx    # Dynamic Good morning/afternoon/evening
│   │   ├── StatsGrid.jsx         # Mission Control metrics cards
│   │   └── RecentChatsList.jsx   # Collapsible 7-day recent chats (max 5 with 'View more')
│   ├── conversations/
│   │   ├── FilterBar.jsx         # Search, Project, Source, Status, Sort toolbar
│   │   ├── ConversationCard.jsx  # Animated card with turn badge, lock pulse, actions
│   │   └── DeleteDialog.jsx      # Confirmation modal with presence lock warnings
│   └── transcript/
│       ├── TranscriptHeader.jsx  # Back button, dynamic title, actions bar
│       ├── TurnCard.jsx          # User / Assistant message turn bubble
│       ├── ThinkingAccordion.jsx # Collapsible chain-of-thought accordion
│       ├── ToolExecutionCard.jsx # Tool invocation & terminal output inspector
│       ├── CodeBlock.jsx         # PrismJS syntax highlighting + copy button
│       ├── FloatingTurnNav.jsx   # Floating nav bar with scroll to top/bottom & Jump-to-Turn dropdown
│       └── ArtifactsDrawer.jsx   # Right-side drawer for Artifacts & Subagent Tree
└── pages/
    ├── HomePage.jsx              # Route: /
    ├── ConversationsPage.jsx     # Route: /conversations
    ├── TranscriptPage.jsx        # Route: /conversations/:id
    ├── SyncPage.jsx              # Route: /sync (Upcoming teaser)
    └── SettingsPage.jsx          # Route: /settings (Upcoming preferences)
```

---

## Verification Plan

### Automated Verification
1. `npm --prefix client run build`:
   - Verifies TypeScript/JSX syntax, asset imports, and Tailwind compilation.
2. `npm test --prefix server`:
   - Verifies full backward compatibility across all 94+ backend tests.

### Manual Verification
1. **Home Page**:
   - Verify greeting changes accurately based on clock (`Good morning` / `Good afternoon` / `Good evening`).
   - Verify Stats cards reflect live counts (1,462 total, 515 active locks).
   - Verify Recent Chats only displays items from past 7 days, defaulting to 5 items with smooth spring expansion on clicking "View more".
2. **Conversations Page**:
   - Search input dynamically filters list with debounced queries.
   - Filter pills (All, CLI, IDE) and project selector update feed instantly.
   - Click "Copy ID" shows visual tooltip / toast feedback.
3. **Transcript Page**:
   - Click any conversation navigates to `/conversations/:id`.
   - Back button returns to `/conversations` preserving scroll position.
   - Assistant "Thinking" accordions expand/collapse smoothly.
   - Tool calls show executed command and terminal output.
   - Artifacts drawer previews markdown files.
