import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { findBrainDir } from './artifactService.js';
import { assertCanonicalContainment } from '../utils/pathSecurity.js';

/**
 * Strips XML wrapping and metadata tags to extract the user's explicit prompt.
 * @param {string} content
 * @returns {string}
 */
export function cleanUserPrompt(content = '') {
  if (typeof content !== 'string') {
    return '';
  }

  let text = content;
  text = text.replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '');
  text = text.replace(/<SYSTEM_REMINDER>[\s\S]*?<\/SYSTEM_REMINDER>/gi, '');
  text = text.replace(/<TASK_DESCRIPTION>[\s\S]*?<\/TASK_DESCRIPTION>/gi, '');
  text = text.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '');
  text = text.replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '');
  text = text.replace(/<USER_PROMPT_HEADER>[\s\S]*?<\/USER_PROMPT_HEADER>/gi, '');
  text = text.replace(/<GRILL_ME>[\s\S]*?<\/GRILL_ME>/gi, '');

  const match = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (match) {
    return match[1].trim();
  }

  return text.replace(/<\/?USER_REQUEST>/gi, '').trim();
}

/**
 * Cleans stringified JSON or quoted values within tool call arguments.
 * @param {any} val
 * @returns {any}
 */
export function cleanToolArgValue(val) {
  if (typeof val === 'string') {
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith('{') && val.endsWith('}')) ||
      (val.startsWith('[') && val.endsWith(']'))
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
  } else if (val && typeof val === 'object' && !Array.isArray(val)) {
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
  const limit = options.limit !== undefined ? Math.max(1, parseInt(options.limit, 10)) : undefined;

  const turns = [];
  const summary = {
    user_messages_count: 0,
    assistant_messages_count: 0,
    tool_calls_count: 0,
    total_raw_steps: rawSteps.length,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cache_read_tokens: 0
  };

  let i = 0;
  while (i < rawSteps.length) {
    const step = rawSteps[i];

    if (step.input_tokens) summary.total_input_tokens += step.input_tokens;
    if (step.output_tokens) summary.total_output_tokens += step.output_tokens;
    if (step.cache_read_tokens) summary.total_cache_read_tokens += step.cache_read_tokens;

    if (step.type === 'USER_INPUT') {
      summary.user_messages_count++;
      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: 'user',
        type: 'user',
        timestamp: step.created_at || step.timestamp || '',
        content: step.content || '',
        clean_prompt: cleanUserPrompt(step.content || ''),
        status: step.status || 'DONE'
      });
      i++;
    } else if (step.type === 'PLANNER_RESPONSE') {
      summary.assistant_messages_count++;

      const toolCalls = (step.tool_calls || []).map((tc, tcIdx) => ({
        id: tc.id || `tc-${tcIdx}`,
        name: tc.name || '',
        args: cleanToolArgValue(tc.args || {}),
        output: null,
        status: 'DONE'
      }));

      summary.tool_calls_count += toolCalls.length;

      // Correlate subsequent GENERIC steps as tool call outputs
      let nextStepIdx = i + 1;
      for (const tc of toolCalls) {
        if (nextStepIdx < rawSteps.length && rawSteps[nextStepIdx].type === 'GENERIC') {
          const genStep = rawSteps[nextStepIdx];
          tc.output = genStep.content || '';
          tc.status = genStep.status || 'DONE';
          if (genStep.input_tokens) summary.total_input_tokens += genStep.input_tokens;
          if (genStep.output_tokens) summary.total_output_tokens += genStep.output_tokens;
          if (genStep.cache_read_tokens) summary.total_cache_read_tokens += genStep.cache_read_tokens;
          nextStepIdx++;
        }
      }

      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: 'assistant',
        type: 'assistant',
        timestamp: step.created_at || step.timestamp || '',
        thinking: step.thinking
          ? (Array.isArray(step.thinking) ? step.thinking : [step.thinking])
          : [],
        content: step.content || '',
        tool_calls: toolCalls,
        tokens: {
          input: step.input_tokens || 0,
          output: step.output_tokens || 0,
          cache_read: step.cache_read_tokens || 0
        },
        status: step.status || 'DONE'
      });

      i = nextStepIdx;
    } else if (step.type === 'SYSTEM_MESSAGE') {
      turns.push({
        id: `turn-${turns.length}`,
        step_index: step.step_index ?? i,
        role: 'system',
        type: 'system',
        timestamp: step.created_at || step.timestamp || '',
        content: step.content || '',
        status: step.status || 'DONE'
      });
      i++;
    } else {
      // Other step types (e.g. standalone GENERIC, CHECKPOINT, ERROR_MESSAGE)
      i++;
    }
  }

  const totalTurns = turns.length;
  const slicedTurns = limit !== undefined ? turns.slice(offset, offset + limit) : turns.slice(offset);

  return {
    conversation_id: conversationId,
    total_turns: totalTurns,
    summary,
    turns: slicedTurns
  };
}

/**
 * Streams, hydrates, and parses a conversation transcript from disk.
 * @param {string} conversationId
 * @param {object} options
 * @returns {Promise<object>}
 */
export async function getConversationTranscript(conversationId, options = {}) {
  const { format = 'turns', limit, offset = 0, rootDir } = options;
  const brainDir = findBrainDir(conversationId, rootDir);

  if (!brainDir) {
    const error = new Error(`Transcript not found for conversation ${conversationId}`);
    error.code = 'TRANSCRIPT_NOT_FOUND';
    error.status = 404;
    throw error;
  }

  const rawTranscriptPath = path.join(brainDir, '.system_generated', 'logs', 'transcript.jsonl');
  const rawFullTranscriptPath = path.join(brainDir, '.system_generated', 'logs', 'transcript_full.jsonl');

  const transcriptPath = assertCanonicalContainment(rawTranscriptPath, [brainDir], {
    notFoundCode: 'TRANSCRIPT_NOT_FOUND',
    notFoundMessage: `Transcript file missing for conversation ${conversationId}`
  });

  let fullLines = null;
  try {
    const safeFullPath = assertCanonicalContainment(rawFullTranscriptPath, [brainDir], {
      notFoundCode: 'TRANSCRIPT_NOT_FOUND'
    });
    fullLines = fs.readFileSync(safeFullPath, 'utf8').split('\n');
  } catch (err) {
    if (err && (err.code === 'PATH_TRAVERSAL' || err.code === 'FORBIDDEN_PATH')) {
      throw err;
    }
    // ignore missing or unreadable transcript_full.jsonl
  }

  const rawSteps = [];
  const fileStream = fs.createReadStream(transcriptPath);
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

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

    // Hydration check
    if (
      stepObj.truncated_fields &&
      Array.isArray(stepObj.truncated_fields) &&
      fullLines &&
      fullLines[lineIdx]
    ) {
      try {
        const fullObj = JSON.parse(fullLines[lineIdx]);
        for (const field of stepObj.truncated_fields) {
          if (fullObj[field] !== undefined) {
            stepObj[field] = fullObj[field];
          }
        }
        delete stepObj.truncated_fields;
      } catch {
        // preserve compact field if full JSON line parsing fails
      }
    }

    rawSteps.push(stepObj);
    lineIdx++;
  }

  if (format === 'raw') {
    const numLimit = limit !== undefined ? Math.max(1, parseInt(limit, 10)) : undefined;
    const numOffset = Math.max(0, parseInt(offset, 10) || 0);
    return {
      conversation_id: conversationId,
      total_steps: rawSteps.length,
      steps: numLimit !== undefined ? rawSteps.slice(numOffset, numOffset + numLimit) : rawSteps.slice(numOffset)
    };
  }

  return structureTurns(conversationId, rawSteps, { limit, offset });
}
