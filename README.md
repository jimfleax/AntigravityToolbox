# Antigravity Conversations Manager

A local management hub and dashboard for Google Antigravity agent conversations across all projects and workspaces.

## Features (Planned & Under Implementation)
- 🗂️ **Cross-Project Discovery**: Automatically inspects Antigravity reserved storage (`~/.gemini/antigravity-cli`, `~/.gemini/antigravity`, `projects.json`) to catalog all agent sessions.
- ⚡ **Full-Text Search (FTS5)**: Fast keyword and phrase search across turn histories, user prompts, agent reasoning, and workspaces.
- 🏷️ **Organization & Categorization**: Group and filter conversations by project, workspace, client modality (CLI vs IDE), active session locks, and date ranges.
- 📊 **Multi-Criteria Sorting**: Sort by recent activity, turn count, title, and timestamp.
- 📖 **Turn-by-Turn Transcript Viewer**: Deeply inspect prompts, agent thinking traces, tool executions, and artifacts directly in browser.
- 🛠️ **Quick Operations**:
  - One-click copy Conversation ID.
  - One-click copy CLI resume command (`agy --conversation <id>`).
  - Safe cascade deletion (cleans SQLite summaries, FTS, trajectory databases, and logs).
  - Export conversations to clean Markdown or JSON.

## Architecture
- **Backend**: Node.js v22 (ES Modules) + Express + SQLite (`node:sqlite` / `better-sqlite3`).
- **Frontend**: Vite + React 19 + Tailwind CSS v4.
- **Documentation & Plan**: See [docs/plans/PHASE_CHECKLIST.md](docs/plans/PHASE_CHECKLIST.md) and [docs/research/antigravity-storage-and-architecture.md](docs/research/antigravity-storage-and-architecture.md).

## Getting Started
```bash
# Install dependencies
npm install
npm --prefix server install
npm --prefix client install

# Run development mode (both server and client)
npm run dev

# Run backend tests
npm test
```
