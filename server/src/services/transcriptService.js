import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { findBrainDir } from "./artifactService.js";
import {
  assertCanonicalContainment,
  resolveExistingEntryInDir,
} from "../utils/pathSecurity.js";
import { createHttpError } from "../utils/httpError.js";

/**
 * Strips XML wrapping and metadata tags to extract the user's explicit prompt.
 * @param {string} content
 * @returns {string}
 */
export function cleanUserPrompt(content = "") {
  if (typeof content !== "string") {
    return "";
  }

  let text = content;
  text = text.replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, "");
  text = text.replace(/<SYSTEM_REMINDER>[\s\S]*?<\/SYSTEM_REMINDER>/gi, "");
  text = text.replace(/<TASK_DESCRIPTION>[\s\S]*?<\/TASK_DESCRIPTION>/gi, "");
  text = text.replace(
    /<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi,
    "",
  );
  text = text.replace(
    /<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi,
    "",
  );
  text = text.replace(
    /<USER_PROMPT_HEADER>[\s\S]*?<\/USER_PROMPT_HEADER>/gi,
    "",
  );
  text = text.replace(/<GRILL_ME>[\s\S]*?<\/GRILL_ME>/gi, "");

  const match = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (match) {
    return match[1].trim();
  }

  return text.replace(/<\/?USER_REQUEST>/gi, "").trim();
}

/**
 * Cleans stringified JSON or quoted values within tool call arguments.
 * @param {any} val
 * @returns {any}
 */
export function cleanToolArgValue(val) {
  if (typeof val === "string") {
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("{") && val.endsWith("}")) ||
      (val.startsWith("[") && val.endsWith("]"))
    ) {
      try {
        const parsed = JSON.parse(val);
        return cleanToolArgValue(parsed);
      } catch {
        // preserve original string if not valid JSON
      }
    }
    if (/^-?\d+$/.test(val) && Number.isSafeInteger(Number(val))) {
      return Number(val);
    }
  } else if (val && typeof val === "object" && !Array.isArray(val)) {
    const cleaned = {};
    for (const [k, v] of Object.entries(val)) {
      cleaned[k] = cleanToolArgValue(v);
    }
    return cleaned;
  } else if (Array.isArray(val)) {
    return val.map(cleanToolArgValue);
  }
  return val;
}

/**
 * Aggregates raw step events into structured turns, correlating tool calls and outputs.
 * @param {string} conversationId
 * @param {Array<object>} rawSteps
 * @param {object} [options]
 * @returns {object}
 */
export function structureTurns(conversationId, rawSteps = [], options = {}) {
  const offset = Math.max(0, parseInt(options.offset, 10) || 0);
  const limit =
    options.limit !== undefined
      ? Math.max(1, parseInt(options.limit, 10))
      : undefined;

  const turns = [];
  const summary = {
    user_messages_count: 0,
    assistant_messages_count: 0,
    tool_calls_count: 0,
    total_raw_steps: rawSteps.length,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cache_read_tokens: 0,
  };

  let i = 0;
  while (i < rawSteps.length) {
    const step = rawSteps[i];

    if (step.input_tokens) summary.total_input_tokens += step.input_tokens;
    if (step.output_tokens) summary.total_output_tokens += step.output_tokens;
    if (step.cache_read_tokens)
      summary.total_cache_read_tokens += step.cache_read_tokens;

    if (step.type === "USER_INPUT") {
      summary.user_messages_count++;
      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: "user",
        type: "user",
        timestamp: step.created_at || step.timestamp || "",
        content: step.content || "",
        clean_prompt: cleanUserPrompt(step.content || ""),
        status: step.status || "DONE",
      });
      i++;
    } else if (step.type === "PLANNER_RESPONSE") {
      summary.assistant_messages_count++;

      const toolCalls = (step.tool_calls || []).map((tc, tcIdx) => ({
        id: tc.id || `tc-${tcIdx}`,
        name: tc.name || "",
        args: cleanToolArgValue(tc.args || {}),
        output: null,
        status: "DONE",
      }));

      summary.tool_calls_count += toolCalls.length;

      // Correlate subsequent GENERIC steps as tool call outputs
      let nextStepIdx = i + 1;
      for (const tc of toolCalls) {
        if (
          nextStepIdx < rawSteps.length &&
          rawSteps[nextStepIdx].type === "GENERIC"
        ) {
          const genStep = rawSteps[nextStepIdx];
          tc.output = genStep.content || "";
          tc.status = genStep.status || "DONE";
          if (genStep.input_tokens)
            summary.total_input_tokens += genStep.input_tokens;
          if (genStep.output_tokens)
            summary.total_output_tokens += genStep.output_tokens;
          if (genStep.cache_read_tokens)
            summary.total_cache_read_tokens += genStep.cache_read_tokens;
          nextStepIdx++;
        }
      }

      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: "assistant",
        type: "assistant",
        timestamp: step.created_at || step.timestamp || "",
        thinking: step.thinking
          ? Array.isArray(step.thinking)
            ? step.thinking
            : [step.thinking]
          : [],
        content: step.content || "",
        tool_calls: toolCalls,
        tokens: {
          input: step.input_tokens || 0,
          output: step.output_tokens || 0,
          cache_read: step.cache_read_tokens || 0,
        },
        status: step.status || "DONE",
      });

      i = nextStepIdx;
    } else if (step.type === "SYSTEM_MESSAGE") {
      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: "system",
        type: "system",
        timestamp: step.created_at || step.timestamp || "",
        content: step.content || "",
        status: step.status || "DONE",
      });
      i++;
    } else {
      // Other step types (e.g. standalone GENERIC, CHECKPOINT, ERROR_MESSAGE)
      i++;
    }
  }

  const totalTurns = turns.length;
  const slicedTurns =
    limit !== undefined
      ? turns.slice(offset, offset + limit)
      : turns.slice(offset);
  const nextOffset = offset + slicedTurns.length;
  const hasMore = nextOffset < totalTurns;

  return {
    conversation_id: conversationId,
    total_turns: totalTurns,
    summary,
    turns: slicedTurns,
    pagination: {
      offset,
      limit: limit ?? totalTurns,
      total: totalTurns,
      hasMore,
      nextOffset: hasMore ? nextOffset : null,
    },
  };
}

const MAX_TRANSCRIPT_CACHE_ENTRIES = 12;
const transcriptCache = new Map();

export function clearTranscriptCache() {
  transcriptCache.clear();
}

function getCachedTranscript(cacheKey) {
  const hit = transcriptCache.get(cacheKey);
  if (!hit) return null;
  // Refresh LRU recency
  transcriptCache.delete(cacheKey);
  transcriptCache.set(cacheKey, hit);
  return hit;
}

function setCachedTranscript(cacheKey, value) {
  if (transcriptCache.has(cacheKey)) {
    transcriptCache.delete(cacheKey);
  } else if (transcriptCache.size >= MAX_TRANSCRIPT_CACHE_ENTRIES) {
    const oldestKey = transcriptCache.keys().next().value;
    if (oldestKey !== undefined) {
      transcriptCache.delete(oldestKey);
    }
  }
  transcriptCache.set(cacheKey, value);
}

function sliceParsedTranscript(
  cached,
  conversationId,
  { format, limit, offset },
) {
  if (format === "raw") {
    const total = cached.rawSteps.length;
    const sliced =
      limit !== undefined
        ? cached.rawSteps.slice(offset, offset + limit)
        : cached.rawSteps.slice(offset);
    const nextOffset = offset + sliced.length;
    const hasMore = nextOffset < total;
    return {
      conversation_id: conversationId,
      total_steps: total,
      steps: sliced,
      pagination: {
        offset,
        limit: limit ?? total,
        total,
        hasMore,
        nextOffset: hasMore ? nextOffset : null,
      },
    };
  }

  const total = cached.structured.turns.length;
  const sliced =
    limit !== undefined
      ? cached.structured.turns.slice(offset, offset + limit)
      : cached.structured.turns.slice(offset);
  const nextOffset = offset + sliced.length;
  const hasMore = nextOffset < total;
  return {
    conversation_id: conversationId,
    total_turns: total,
    summary: cached.structured.summary,
    turns: sliced,
    pagination: {
      offset,
      limit: limit ?? total,
      total,
      hasMore,
      nextOffset: hasMore ? nextOffset : null,
    },
  };
}

/**
 * Streams `transcript_full.jsonl` line-by-line only for line indices that have truncated fields,
 * avoiding synchronous whole-file `readFileSync` spikes on large conversations.
 */
async function hydrateTruncatedSteps(
  safeFullPath,
  truncatedByLineIdx,
  brainDir,
) {
  if (!safeFullPath || truncatedByLineIdx.size === 0) return;

  const canonicalRoot = fs.realpathSync(brainDir);
  const rootPrefix = canonicalRoot.endsWith(path.sep)
    ? canonicalRoot
    : canonicalRoot + path.sep;
  const resolvedFullPath = path.resolve(safeFullPath);
  if (!resolvedFullPath.startsWith(rootPrefix)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: transcript_full.jsonl escapes brain directory",
    );
  }

  const fullStream = fs.createReadStream(resolvedFullPath, {
    encoding: "utf8",
  });
  const fullRl = readline.createInterface({
    input: fullStream,
    crlfDelay: Infinity,
  });
  let fullIdx = 0;

  try {
    for await (const line of fullRl) {
      const targetStep = truncatedByLineIdx.get(fullIdx);
      if (targetStep && line) {
        try {
          const fullObj = JSON.parse(line);
          for (const field of targetStep.truncated_fields) {
            if (fullObj[field] !== undefined) {
              targetStep[field] = fullObj[field];
            }
          }
          delete targetStep.truncated_fields;
        } catch {
          // preserve compact field if full JSON line parsing fails
        }
        truncatedByLineIdx.delete(fullIdx);
        if (truncatedByLineIdx.size === 0) {
          break;
        }
      }
      fullIdx++;
    }
  } finally {
    fullRl.close();
    fullStream.destroy();
  }
}

/**
 * Streams, hydrates, and parses a conversation transcript from disk with bounded LRU caching.
 * @param {string} conversationId
 * @param {object} options
 * @returns {Promise<object>}
 */
export async function getConversationTranscript(conversationId, options = {}) {
  const { format = "turns", limit, offset = 0, rootDir } = options;
  const numLimit =
    limit !== undefined ? Math.max(1, parseInt(limit, 10)) : undefined;
  const numOffset = Math.max(0, parseInt(offset, 10) || 0);
  const brainDir = findBrainDir(conversationId, rootDir);

  if (!brainDir) {
    const error = new Error(
      `Transcript not found for conversation ${conversationId}`,
    );
    error.code = "TRANSCRIPT_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  const rawLogsDir = path.join(brainDir, ".system_generated", "logs");
  const logsDir = assertCanonicalContainment(rawLogsDir, [brainDir], {
    notFoundCode: "TRANSCRIPT_NOT_FOUND",
    notFoundMessage: `Transcript file missing for conversation ${conversationId}`,
  });

  const transcriptPath = resolveExistingEntryInDir(logsDir, "transcript.jsonl");
  if (!transcriptPath) {
    throw createHttpError(
      404,
      "TRANSCRIPT_NOT_FOUND",
      `Transcript file missing for conversation ${conversationId}`,
    );
  }

  const safeFullPath = resolveExistingEntryInDir(
    logsDir,
    "transcript_full.jsonl",
  );

  const canonicalBrainDir = fs.realpathSync(brainDir);
  const brainPrefix = canonicalBrainDir.endsWith(path.sep)
    ? canonicalBrainDir
    : canonicalBrainDir + path.sep;

  let fullMtimeMs = 0;
  if (safeFullPath) {
    const resolvedFull = path.resolve(safeFullPath);
    if (!resolvedFull.startsWith(brainPrefix)) {
      throw createHttpError(
        403,
        "PATH_TRAVERSAL",
        "Access denied: transcript_full.jsonl escapes brain directory",
      );
    }
    fullMtimeMs = fs.statSync(resolvedFull).mtimeMs;
  }

  const resolvedTranscript = path.resolve(transcriptPath);
  if (!resolvedTranscript.startsWith(brainPrefix)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: transcript.jsonl escapes brain directory",
    );
  }

  const stat = fs.statSync(resolvedTranscript);
  const cacheKey = `${brainDir}:${conversationId}:${stat.mtimeMs}:${stat.size}:${fullMtimeMs}`;
  const cached = getCachedTranscript(cacheKey);
  if (cached) {
    return sliceParsedTranscript(cached, conversationId, {
      format,
      limit: numLimit,
      offset: numOffset,
    });
  }

  const rawSteps = [];
  const truncatedByLineIdx = new Map();
  const fileStream = fs.createReadStream(resolvedTranscript, {
    encoding: "utf8",
  });
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity,
  });

  let lineIdx = 0;
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) {
      lineIdx++;
      continue;
    }

    let stepObj;
    try {
      stepObj = JSON.parse(trimmed);
    } catch {
      lineIdx++;
      continue;
    }

    if (
      stepObj.truncated_fields &&
      Array.isArray(stepObj.truncated_fields) &&
      safeFullPath
    ) {
      truncatedByLineIdx.set(lineIdx, stepObj);
    }

    rawSteps.push(stepObj);
    lineIdx++;
  }

  await hydrateTruncatedSteps(safeFullPath, truncatedByLineIdx, brainDir);

  const structured = structureTurns(conversationId, rawSteps, { offset: 0 });
  const entry = { rawSteps, structured };
  setCachedTranscript(cacheKey, entry);

  return sliceParsedTranscript(entry, conversationId, {
    format,
    limit: numLimit,
    offset: numOffset,
  });
}
