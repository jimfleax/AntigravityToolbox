/**
 * Cleans system tags, context summaries, and boilerplate from user input strings
 * @param {string} raw - Raw user prompt
 * @returns {string} - Cleaned user prompt text
 */
export function cleanUserPrompt(raw) {
  if (!raw || typeof raw !== "string") return "";

  let cleaned = raw;
  // Remove <CONTEXT_SUMMARY>...</CONTEXT_SUMMARY>
  cleaned = cleaned.replace(
    /<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi,
    "",
  );
  // Remove <SYSTEM_REMINDER>...</SYSTEM_REMINDER>
  cleaned = cleaned.replace(
    /<SYSTEM_REMINDER>[\s\S]*?<\/SYSTEM_REMINDER>/gi,
    "",
  );
  // Remove <TASK_DESCRIPTION>...</TASK_DESCRIPTION>
  cleaned = cleaned.replace(
    /<TASK_DESCRIPTION>[\s\S]*?<\/TASK_DESCRIPTION>/gi,
    "",
  );
  // Remove <ADDITIONAL_METADATA>...</ADDITIONAL_METADATA>
  cleaned = cleaned.replace(
    /<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi,
    "",
  );
  // Remove <USER_SETTINGS_CHANGE>...</USER_SETTINGS_CHANGE>
  cleaned = cleaned.replace(
    /<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi,
    "",
  );
  // Remove <USER_PROMPT_HEADER>...</USER_PROMPT_HEADER>
  cleaned = cleaned.replace(
    /<USER_PROMPT_HEADER>[\s\S]*?<\/USER_PROMPT_HEADER>/gi,
    "",
  );
  // Remove slash command doc blocks like <GRILL_ME>...</GRILL_ME>
  cleaned = cleaned.replace(/<GRILL_ME>[\s\S]*?<\/GRILL_ME>/gi, "");

  // Extract content between <USER_REQUEST>...</USER_REQUEST> if present
  const userReqMatch = cleaned.match(
    /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i,
  );
  if (userReqMatch && userReqMatch[1]) {
    cleaned = userReqMatch[1];
  } else {
    cleaned = cleaned.replace(/<\/?USER_REQUEST>/gi, "");
  }

  return cleaned.trim();
}

/**
 * Strips internal runtime instructions and system message injections from assistant responses
 * @param {string} raw - Raw assistant response content
 * @returns {string} - Cleaned markdown response
 */
export function cleanAssistantResponse(raw) {
  if (!raw || typeof raw !== "string") return "";

  let cleaned = raw;
  // Remove "The following is a <SYSTEM_MESSAGE>..." wrapper blocks
  cleaned = cleaned.replace(
    /The following is a <SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi,
    "",
  );
  // Remove raw <SYSTEM_MESSAGE>...</SYSTEM_MESSAGE>
  cleaned = cleaned.replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, "");
  // Remove runtime two-action instruction banners
  cleaned = cleaned.replace(
    /YOU MUST TAKE ONE OF THE FOLLOWING TWO ACTIONS:[\s\S]*?DO NOTHING ELSE\.?/gi,
    "",
  );

  return cleaned.trim();
}

/**
 * Parses internal SYSTEM_MESSAGE content for background task info
 * @param {string} content
 * @returns {Object}
 */
export function parseSystemMessage(content) {
  if (!content || typeof content !== "string") {
    return { summary: "System Event", output: "", isFailed: false };
  }

  const taskIdMatch = content.match(/Task id ["']([^"']+)["']/i);
  const taskId = taskIdMatch ? taskIdMatch[1] : null;
  const shortTaskId = taskId ? taskId.split("/").pop() || taskId : null;

  const isCanceled = /was canceled/i.test(content);
  const isFailed =
    isCanceled ||
    /failed|exited with code [1-9]|RESOURCE_EXHAUSTED/i.test(content);

  // Extract command output if present
  let output = content;
  const outputMatch = content.match(
    /Command output:\s*([\s\S]*?)(?:Log:|<\/SYSTEM_MESSAGE>|$)/i,
  );
  if (outputMatch && outputMatch[1]) {
    output = outputMatch[1].trim();
  } else {
    const msgMatch = content.match(
      /content=([\s\S]*?)(?:Log:|<\/SYSTEM_MESSAGE>|$)/i,
    );
    if (msgMatch && msgMatch[1]) {
      output = msgMatch[1].trim();
    }
  }

  let summary = "System Event";
  if (shortTaskId) {
    if (isCanceled) {
      summary = `Background Task: ${shortTaskId} (Canceled)`;
    } else if (isFailed) {
      summary = `Background Task: ${shortTaskId} (Failed)`;
    } else {
      summary = `Background Task: ${shortTaskId} (Completed)`;
    }
  } else if (/RESOURCE_EXHAUSTED/i.test(content)) {
    summary = "System Warning: Resource Quota Exhausted";
  } else if (/subagent/i.test(content)) {
    summary = "Subagent Event";
  }

  return {
    taskId,
    shortTaskId,
    summary,
    output,
    isFailed,
  };
}

/**
 * Returns a human-friendly display name or summary for a tool call
 * @param {Object} toolCall
 * @returns {string}
 */
export function getToolDisplayName(toolCall) {
  if (!toolCall) return "Action";

  const args = toolCall.args || toolCall.arguments || {};

  if (
    args.toolSummary &&
    typeof args.toolSummary === "string" &&
    args.toolSummary.trim()
  ) {
    return args.toolSummary.trim();
  }

  const name = toolCall.name || toolCall.tool_name || "tool";

  if (name === "run_command" && args.CommandLine) {
    const cmd = String(args.CommandLine).trim();
    return cmd.length > 40 ? `Run: ${cmd.slice(0, 40)}...` : `Run: ${cmd}`;
  }

  if (
    (name === "read_file" || name === "edit_file" || name === "write_file") &&
    args.Path
  ) {
    return `${name}: ${args.Path}`;
  }

  return name;
}

/**
 * Transforms flat transcript turns into structured Conversational Exchanges.
 * Consecutive assistant actions, reasoning blocks, tool executions, and
 * background events are grouped under their originating user prompt.
 *
 * @param {Array<Object>} turns - Array of turn objects from API
 * @returns {Array<Object>} - Grouped exchanges
 */
export function groupTurnsIntoExchanges(turns) {
  if (!turns || !Array.isArray(turns) || turns.length === 0) {
    return [];
  }

  const exchanges = [];
  let currentExchange = null;

  const ensureExchange = (timestamp, status = "DONE") => {
    if (!currentExchange) {
      currentExchange = {
        id: `exchange-${exchanges.length}`,
        exchange_index: exchanges.length + 1,
        userPrompt: "",
        rawUserPrompt: "",
        timestamp: timestamp || "",
        status,
        activity: {
          hasActivity: false,
          totalActions: 0,
          thinking: [],
          toolCalls: [],
        },
        assistantResponse: "",
        metrics: {
          step_count: 0,
        },
      };
      exchanges.push(currentExchange);
    }
    return currentExchange;
  };

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const isUser = turn.role === "user" || turn.type === "user";
    const isSystem = turn.role === "system" || turn.type === "system";

    if (isUser) {
      const cleanPrompt =
        turn.clean_prompt || cleanUserPrompt(turn.content || "");
      currentExchange = {
        id: `exchange-${exchanges.length}`,
        exchange_index: exchanges.length + 1,
        userPrompt: cleanPrompt,
        rawUserPrompt: turn.content || "",
        timestamp: turn.timestamp || "",
        status: turn.status || "DONE",
        activity: {
          hasActivity: false,
          totalActions: 0,
          thinking: [],
          toolCalls: [],
        },
        assistantResponse: "",
        metrics: {
          step_count: 1,
        },
      };
      exchanges.push(currentExchange);
    } else if (isSystem) {
      // System message: Never leak into assistantResponse
      const ex = ensureExchange(turn.timestamp, turn.status);
      ex.metrics.step_count += 1;

      const parsed = parseSystemMessage(turn.content || "");

      // Check if there is an existing tool call in this exchange waiting for background completion
      let matchedTool = null;
      if (parsed.taskId) {
        matchedTool = ex.activity.toolCalls.find(
          (tc) =>
            tc.output &&
            typeof tc.output === "string" &&
            tc.output.includes(parsed.taskId),
        );
      }

      if (matchedTool) {
        // Correlate: Append background output directly to the original tool call!
        matchedTool.output = (
          matchedTool.output +
          "\n\n" +
          parsed.output
        ).trim();
        matchedTool.status = parsed.isFailed ? "FAILED" : "DONE";
      } else {
        // Add as a sleek Background Task / System Event chip in the Activity drawer
        ex.activity.toolCalls.push({
          id: turn.id || `sys-${ex.activity.toolCalls.length}`,
          name: "system_task",
          summary: parsed.summary,
          args: parsed.taskId ? { taskId: parsed.taskId } : {},
          output: parsed.output || turn.content,
          status: parsed.isFailed ? "FAILED" : "DONE",
        });
        ex.activity.totalActions += 1;
      }

      ex.activity.hasActivity = true;
    } else {
      // Assistant step
      const ex = ensureExchange(turn.timestamp, turn.status);
      ex.metrics.step_count += 1;

      // Collect thinking
      if (turn.thinking) {
        if (Array.isArray(turn.thinking)) {
          for (const th of turn.thinking) {
            if (typeof th === "string" && th.trim()) {
              ex.activity.thinking.push(th.trim());
            }
          }
        } else if (typeof turn.thinking === "string" && turn.thinking.trim()) {
          ex.activity.thinking.push(turn.thinking.trim());
        }
      }

      // Collect tool calls
      const tools = turn.tool_calls || turn.toolCalls || [];
      if (Array.isArray(tools) && tools.length > 0) {
        for (const tc of tools) {
          const rawArgs = tc.args !== undefined ? tc.args : tc.arguments;
          const summary = getToolDisplayName(tc);
          ex.activity.toolCalls.push({
            id: tc.id || `tc-${ex.activity.toolCalls.length}`,
            name: tc.name || tc.tool_name || "unknown_tool",
            summary,
            args: rawArgs,
            output: tc.output !== undefined ? tc.output : null,
            status: tc.status || "DONE",
          });
          ex.activity.totalActions += 1;
        }
      }

      // Collect assistant markdown text response (sanitized)
      if (turn.content && typeof turn.content === "string") {
        const cleanedContent = cleanAssistantResponse(turn.content);
        if (cleanedContent) {
          if (ex.assistantResponse) {
            ex.assistantResponse += "\n\n" + cleanedContent;
          } else {
            ex.assistantResponse = cleanedContent;
          }
        }
      }

      ex.activity.hasActivity =
        ex.activity.thinking.length > 0 || ex.activity.toolCalls.length > 0;
    }
  }

  return exchanges;
}
