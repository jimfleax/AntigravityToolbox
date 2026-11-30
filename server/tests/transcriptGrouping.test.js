import { describe, it, expect } from "vitest";
import {
  groupTurnsIntoExchanges,
  getToolDisplayName,
  cleanUserPrompt,
  cleanAssistantResponse,
} from "../../client/src/utils/transcriptGrouping.js";

describe("Transcript Grouping Utility (groupTurnsIntoExchanges)", () => {
  it("should handle empty or null turns gracefully", () => {
    expect(groupTurnsIntoExchanges([])).toEqual([]);
    expect(groupTurnsIntoExchanges(null)).toEqual([]);
    expect(groupTurnsIntoExchanges(undefined)).toEqual([]);
  });

  it("should group a single prompt and direct assistant response into one exchange", () => {
    const turns = [
      {
        id: "turn-0",
        role: "user",
        type: "user",
        timestamp: "2026-11-14T20:00:00Z",
        content: "Hello Antigravity",
        clean_prompt: "Hello Antigravity",
        status: "DONE",
      },
      {
        id: "turn-1",
        role: "assistant",
        type: "assistant",
        timestamp: "2026-11-14T20:00:05Z",
        thinking: ["Thinking about greeting"],
        content: "Hello! How can I help you today?",
        tool_calls: [],
        status: "DONE",
      },
    ];

    const exchanges = groupTurnsIntoExchanges(turns);
    expect(exchanges).toHaveLength(1);

    const ex = exchanges[0];
    expect(ex.id).toBe("exchange-0");
    expect(ex.userPrompt).toBe("Hello Antigravity");
    expect(ex.assistantResponse).toBe("Hello! How can I help you today?");
    expect(ex.activity.hasActivity).toBe(true);
    expect(ex.activity.thinking).toEqual(["Thinking about greeting"]);
    expect(ex.activity.toolCalls).toEqual([]);
    expect(ex.activity.totalActions).toBe(0);
  });

  it("should aggregate multiple assistant planner turns (tools, outputs, thinking) under the same user exchange", () => {
    const turns = [
      {
        id: "turn-0",
        role: "user",
        type: "user",
        timestamp: "2026-11-14T20:00:00Z",
        content: "<USER_REQUEST>\nFix the button color\n</USER_REQUEST>",
        clean_prompt: "Fix the button color",
        status: "DONE",
      },
      {
        id: "turn-1",
        role: "assistant",
        type: "assistant",
        timestamp: "2026-11-14T20:00:02Z",
        thinking: ["Need to locate the button file"],
        tool_calls: [
          {
            id: "tc-0",
            name: "read_file",
            args: {
              Path: "/src/Button.jsx",
              toolSummary: "Read Button component",
            },
            output: "export function Button() { ... }",
            status: "DONE",
          },
        ],
        content: "",
      },
      {
        id: "turn-2",
        role: "assistant",
        type: "assistant",
        timestamp: "2026-11-14T20:00:06Z",
        thinking: ["Now edit the button color to blue"],
        tool_calls: [
          {
            id: "tc-1",
            name: "edit_file",
            args: {
              Path: "/src/Button.jsx",
              toolSummary: "Change button color to blue",
            },
            output: "Successfully edited file",
            status: "DONE",
          },
        ],
        content: "",
      },
      {
        id: "turn-3",
        role: "assistant",
        type: "assistant",
        timestamp: "2026-11-14T20:00:10Z",
        thinking: ["Verification complete, replying to user"],
        tool_calls: [],
        content: "I have successfully updated the button color to blue.",
      },
    ];

    const exchanges = groupTurnsIntoExchanges(turns);
    expect(exchanges).toHaveLength(1);

    const ex = exchanges[0];
    expect(ex.userPrompt).toBe("Fix the button color");
    expect(ex.assistantResponse).toBe(
      "I have successfully updated the button color to blue.",
    );
    expect(ex.activity.hasActivity).toBe(true);
    expect(ex.activity.totalActions).toBe(2);
    expect(ex.activity.toolCalls).toHaveLength(2);
    expect(ex.activity.toolCalls[0].summary).toBe("Read Button component");
    expect(ex.activity.toolCalls[1].summary).toBe(
      "Change button color to blue",
    );
    expect(ex.activity.thinking).toHaveLength(3);
  });

  it("should split multiple user prompts into separate exchanges", () => {
    const turns = [
      { id: "turn-0", role: "user", content: "Step 1", clean_prompt: "Step 1" },
      { id: "turn-1", role: "assistant", content: "Done step 1" },
      { id: "turn-2", role: "user", content: "Step 2", clean_prompt: "Step 2" },
      { id: "turn-3", role: "assistant", content: "Done step 2" },
    ];

    const exchanges = groupTurnsIntoExchanges(turns);
    expect(exchanges).toHaveLength(2);
    expect(exchanges[0].userPrompt).toBe("Step 1");
    expect(exchanges[0].assistantResponse).toBe("Done step 1");
    expect(exchanges[1].userPrompt).toBe("Step 2");
    expect(exchanges[1].assistantResponse).toBe("Done step 2");
  });

  it("should extract human-friendly tool display names and fallback appropriately", () => {
    expect(
      getToolDisplayName({
        name: "run_command",
        args: { toolSummary: "Run unit test execution" },
      }),
    ).toBe("Run unit test execution");
    expect(
      getToolDisplayName({
        name: "read_file",
        args: { Path: "/client/src/App.jsx" },
      }),
    ).toBe("read_file: /client/src/App.jsx");
    expect(getToolDisplayName({ name: "custom_mcp" })).toBe("custom_mcp");
  });

  it("should NEVER leak SYSTEM_MESSAGE steps into assistantResponse, but capture them in activity toolCalls", () => {
    const turns = [
      {
        id: "turn-0",
        role: "user",
        content: "Build the project",
        clean_prompt: "Build the project",
      },
      {
        id: "turn-1",
        role: "assistant",
        thinking: ["Starting build command"],
        tool_calls: [
          {
            id: "tc-0",
            name: "run_command",
            args: {
              CommandLine: "npm run build",
              WaitMsBeforeAsync: 500,
              toolSummary: "Run client build",
            },
            output:
              "Tool is running as a background task with task id: conv-1/task-44",
          },
        ],
        content: "",
      },
      {
        id: "turn-2",
        role: "system",
        type: "system",
        content:
          'The following is a <SYSTEM_MESSAGE> not actually sent by the user. It is provided by the system as important information to pay attention to.\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-11-14T18:08:20Z sender=conv-1/task-44 priority=MESSAGE_PRIORITY_HIGH content=Task id "conv-1/task-44" finished with result:\nCommand exited with code 0.\n\nCommand output:\nvite build completed successfully\n</SYSTEM_MESSAGE>',
      },
      {
        id: "turn-3",
        role: "assistant",
        thinking: ["Build finished successfully, informing user"],
        tool_calls: [],
        content: "The build completed successfully!",
      },
    ];

    const exchanges = groupTurnsIntoExchanges(turns);
    expect(exchanges).toHaveLength(1);

    const ex = exchanges[0];
    // Assistant response must NOT contain the SYSTEM_MESSAGE dump
    expect(ex.assistantResponse).toBe("The build completed successfully!");
    expect(ex.assistantResponse).not.toContain("<SYSTEM_MESSAGE>");
    expect(ex.assistantResponse).not.toContain(
      "The following is a <SYSTEM_MESSAGE>",
    );

    // The activity drawer must contain the tool action and/or the background task result
    expect(ex.activity.hasActivity).toBe(true);
    expect(ex.activity.toolCalls.length).toBeGreaterThanOrEqual(1);
  });

  it("cleanUserPrompt should strip CONTEXT_SUMMARY, SYSTEM_REMINDER, ADDITIONAL_METADATA, and slash command blocks", () => {
    const raw = `<CONTEXT_SUMMARY>
Previous session summary:
Did something yesterday.
</CONTEXT_SUMMARY>
<USER_REQUEST>
Please deploy the application
</USER_REQUEST>
<ADDITIONAL_METADATA>
The current local time is 10:00 AM.
<GRILL_ME>
Interview instructions here...
</GRILL_ME>
</ADDITIONAL_METADATA>`;

    const cleaned = cleanUserPrompt(raw);
    expect(cleaned).toBe("Please deploy the application");
    expect(cleaned).not.toContain("CONTEXT_SUMMARY");
    expect(cleaned).not.toContain("ADDITIONAL_METADATA");
    expect(cleaned).not.toContain("GRILL_ME");
  });

  it("cleanAssistantResponse should strip runtime instruction banners", () => {
    const raw = `I have started the build process.

YOU MUST TAKE ONE OF THE FOLLOWING TWO ACTIONS: A) either proceed to other relevant work (if any) or, B) simply update the user with a short message and end the turn.
DO NOTHING ELSE.`;

    const cleaned = cleanAssistantResponse(raw);
    expect(cleaned).toBe("I have started the build process.");
    expect(cleaned).not.toContain(
      "YOU MUST TAKE ONE OF THE FOLLOWING TWO ACTIONS",
    );
  });
});
