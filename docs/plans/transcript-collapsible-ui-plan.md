# Implementation Plan: Collapsible Conversational Exchanges in Transcript View

## 1. Overview

Transform the transcript view in Google Antigravity Conversations Hub from a fragmented list of individual raw turn cards into a clean, hierarchical conversational experience matching the official Antigravity IDE and CLI.

Consecutive raw steps (`USER_INPUT`, `PLANNER_RESPONSE`, `GENERIC`) will be grouped into unified **Conversational Exchanges** where agent reasoning (`thinking`) and tool execution outputs are collapsed into interactive micro-chips by default, keeping the reading flow focused on user prompts and final assistant responses.

---

## 2. Agreed Seams & Architecture

### Seam 1: Pure Data Transformation Seam

- **Module**: `client/src/utils/transcriptGrouping.js`
- **Function**: `groupTurnsIntoExchanges(turns)`
- **Input**: Array of flat turn objects returned by `/api/conversations/:id/transcript?format=turns`
- **Output**: Array of `Exchange` objects:
  ```ts
  interface Exchange {
    id: string;
    exchange_index: number;
    userPrompt: string;
    rawUserPrompt: string;
    timestamp: string;
    activity: {
      hasActivity: boolean;
      totalActions: number;
      thinking: string[];
      toolCalls: Array<{
        id: string;
        name: string;
        summary: string;
        args: Record<string, any> | string;
        output: string | null;
        status: string;
      }>;
    };
    assistantResponse: string;
    metrics: {
      input_tokens?: number;
      output_tokens?: number;
      step_count: number;
    };
  }
  ```
- **Test Seam**: `client/src/utils/transcriptGrouping.test.js`

### Seam 2: UI Component Seams

- **`ToolCallChip.jsx`**: Compact, single-line chip displaying tool icon, human-readable summary (`args.toolSummary` with fallback to tool name), status badge, and expandable drawer for stdin arguments & stdout result.
- **`ExchangeCard.jsx`**: Unifies User Prompt bubble, Collapsible Activity Section (thinking + tool chips), and prominent Markdown Assistant Response.
- **`TranscriptPage.jsx`**: Integrates `groupTurnsIntoExchanges`, adds toolbar controls ("Expand All / Collapse All", "Conversational View vs Raw Step View", Tool Filter).

---

## 3. Tasks Breakdown (Subagent-Driven & TDD)

### Task 1: TDD for `transcriptGrouping.js`

- **Seam**: `client/src/utils/transcriptGrouping.js`
- **TDD Cycle**:
  1. **Red**: Write unit test suite `client/src/utils/transcriptGrouping.test.js` covering:
     - Single user prompt with no tools (direct text reply).
     - Multi-turn exchange with multiple `PLANNER_RESPONSE` steps (thinking + multiple tool calls + outputs + final response).
     - Filtering of system prompt wrappers (`<USER_REQUEST>`, `<ADDITIONAL_METADATA>`, etc.).
     - Extraction of `args.toolSummary` for friendly chip titles.
     - Edge cases: Empty turns array, conversation starting without explicit `USER_INPUT`.
  2. **Green**: Implement `groupTurnsIntoExchanges` in `client/src/utils/transcriptGrouping.js` to satisfy all tests.
  3. **Verify**: Execute test runner and verify 100% pass rate.

### Task 2: Build `ToolCallChip.jsx` Component

- **Seam**: `client/src/components/transcript/ToolCallChip.jsx`
- **Requirements**:
  - Contextual icon mapping:
    - `run_command` -> `Terminal`
    - `read_file` -> `FileText`
    - `edit_file` / `write_file` -> `Edit3` / `FileCode`
    - `ask_question` / `send_message` -> `MessageSquare`
    - `search_web` / `jina_web_fetch` -> `Globe`
    - default -> `Wrench`
  - Collapsed state: 36px height row showing tool icon, title (`summary`), status badge (`DONE` in subtle green / `FAILED` in red), and chevron.
  - Expanded state: Animated disclosure revealing:
    - Formatted Input Arguments (`<pre>` syntax-styled)
    - Terminal Output / File Contents (`<pre>` syntax-styled, max height with scroll)
    - Copy buttons for input and output

### Task 3: Build `ExchangeCard.jsx` Component

- **Seam**: `client/src/components/transcript/ExchangeCard.jsx`
- **Requirements**:
  - Exchange index badge (e.g. `Exchange #1`).
  - User Prompt bubble: Distinct styling with user avatar, timestamp, and clean prompt text.
  - Collapsible Activity Section:
    - Summary header: `"Completed X tool actions · Y thinking processes"`
    - Expand/collapse chevron for the entire activity block (collapsed by default).
    - Nested Thinking Accordion with light warning theme (`bg-presence-warning-surface`).
    - Grid/list of `ToolCallChip`s.
  - Assistant Response: Prominently displayed markdown rendering with copyable code blocks, table support, and typography.
  - Metrics row: Duration, token usage, tool count.

### Task 4: Integrate into `TranscriptPage.jsx` & Add Global Controls

- **Seam**: `client/src/pages/TranscriptPage.jsx`
- **Requirements**:
  - Hook `groupTurnsIntoExchanges` into the `turns` state via `useMemo`.
  - Add Global View Controls in the transcript header:
    - "Expand All Activity" / "Collapse All Activity" button.
    - View Mode Switcher: "Conversational" (default) vs "Raw Steps" (fallback for debugging).
    - Search input to filter exchanges by query.
  - Ensure tree node and artifact sidebar components continue to function seamlessly.

### Task 5: Quality Gate & Code Review

- **Subagent**: `code-reviewer`
- **Checks**:
  - Run full test suite (`npm test`).
  - Run ESLint (`npm run lint`).
  - Run production build (`npm run build`).
  - Inspect diff against architectural guidelines and clean code standards.
