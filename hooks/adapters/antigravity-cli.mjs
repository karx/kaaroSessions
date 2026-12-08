/**
 * hooks/adapters/antigravity-cli.mjs
 *
 * Converts Antigravity CLI (~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl)
 * records → NormalizedRecord[].
 *
 * Key differences from Antigravity IDE (adapters/antigravity.mjs):
 * - PLANNER_RESPONSE carries `model`, per-turn `input_tokens` (uncached),
 *   `cache_read_tokens`, `output_tokens`, and `thinking` strings.
 * - Tool calls use CLI tool names (`read_file`, `write_file`, `edit_file`,
 *   `run_command`, `invoke_subagent`, `ask_question`, `search_web`, …) with
 *   `Path` / `Target` / `Replacement` / `CommandLine` args.
 * - Tool results arrive as `type: "GENERIC"` (`source: "MODEL"`) in 1:1 order
 *   after the preceding `PLANNER_RESPONSE.tool_calls`; non-zero shell exit
 *   codes report `status: "DONE"` with `Command exited with code <N>.` in content.
 */

import {
  parseArgValue,
  extractModelChange,
  extractUserMessage,
  extractCliDisplayText,
  parseCliToolResultError,
  REC_TYPE_TO_TOOL,
} from '../helpers/antigravity-cli-helpers.mjs';
import { categorizeBash } from '../helpers/analyze-helpers.mjs';
import { isBashToolName } from '../action-keys.mjs';
import { finalTurnSignal, inputToolSignal } from '../helpers/turn-signals.mjs';

const HARNESS = 'antigravity-cli';

function hasNumericTokens(rec) {
  return typeof rec.input_tokens === 'number'
    || typeof rec.output_tokens === 'number'
    || typeof rec.cache_read_tokens === 'number'
    || typeof rec.cache_create_tokens === 'number';
}

function buildToolInput(name, args) {
  const command = parseArgValue(args.CommandLine);
  const input = {
    file_path:     parseArgValue(args.Path || args.AbsolutePath || args.TargetFile),
    command,
    Cwd:           parseArgValue(args.Cwd),
    DirectoryPath: parseArgValue(args.DirectoryPath),
  };

  const lower = name.toLowerCase();
  if (lower === 'edit_file' || lower === 'replace_file_content') {
    const oldStr = parseArgValue(args.Target || args.TargetContent);
    const newStr = parseArgValue(args.Replacement || args.ReplacementContent);
    if (oldStr != null) input.old_string = oldStr;
    if (newStr != null) input.new_string = newStr;
  } else if (lower === 'invoke_subagent') {
    const desc = parseArgValue(args.Role) || parseArgValue(args.Prompt);
    if (desc != null) input.description = desc;
  } else if (lower === 'search_web') {
    const query = parseArgValue(args.query);
    if (query != null) input.query = query;
  }

  return input;
}

/**
 * @param {object[]} records — raw Antigravity CLI JSONL records
 * @returns {object[]} NormalizedRecord[]
 */
export function recordsToNormalized(records) {
  const out = [];
  const pendingTools = [];
  let lastPlannerModel = null;

  for (const rec of records) {
    const ts = rec.created_at ?? null;
    let handled = false;

    if (rec.type === 'USER_INPUT' && rec.source === 'USER_EXPLICIT') {
      handled = true;
      pendingTools.length = 0;
      const content = rec.content || '';
      const text = extractUserMessage(content);
      const displayText = extractCliDisplayText(content);
      const origin = displayText?.startsWith('/') ? 'command' : 'human';
      out.push({
        kind: 'user_turn',
        harness: HARNESS,
        ts,
        text,
        display_text: displayText,
        origin,
      });

      const model = extractModelChange(content);
      if (model) {
        out.push({ kind: 'session_meta', harness: HARNESS, ts, model, overwrite: true });
      }
    }

    if (rec.type === 'PLANNER_RESPONSE' && rec.source === 'MODEL') {
      handled = true;
      const turn = { kind: 'assistant_turn', harness: HARNESS, ts };
      if (typeof rec.model === 'string' && rec.model) {
        turn.model = rec.model;
        if (rec.model !== lastPlannerModel) {
          lastPlannerModel = rec.model;
          out.push({ kind: 'session_meta', harness: HARNESS, ts, model: rec.model, overwrite: true });
        }
      }
      out.push(turn);

      if (hasNumericTokens(rec)) {
        out.push({
          kind: 'tokens',
          harness: HARNESS,
          ts,
          tokens: {
            input:        typeof rec.input_tokens === 'number'        ? rec.input_tokens        : 0,
            output:       typeof rec.output_tokens === 'number'       ? rec.output_tokens       : 0,
            cache_create: typeof rec.cache_create_tokens === 'number' ? rec.cache_create_tokens : 0,
            cache_read:   typeof rec.cache_read_tokens === 'number'   ? rec.cache_read_tokens   : 0,
          },
        });
      }

      if (typeof rec.thinking === 'string' && rec.thinking.trim()) {
        out.push({
          kind: 'content_block',
          harness: HARNESS,
          ts,
          block_type: 'thinking',
          text: rec.thinking.trim(),
        });
      }

      const trimmedText = typeof rec.content === 'string' ? rec.content.trim() : '';
      if (trimmedText) {
        out.push({
          kind: 'content_block',
          harness: HARNESS,
          ts,
          block_type: 'text',
          text: trimmedText,
        });
      }

      const toolCalls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
      for (const tc of toolCalls) {
        const name = tc.name || 'unknown';
        const args = tc.args || {};
        const input = buildToolInput(name, args);
        const category = isBashToolName(name) ? categorizeBash(input.command) : null;
        out.push({
          kind: 'tool_use',
          harness: HARNESS,
          ts,
          tool: name,
          category,
          input,
        });
        pendingTools.push(name);

        const sig = inputToolSignal(name, null, HARNESS, ts);
        if (sig) out.push(sig);
      }

      if (toolCalls.length === 0 && trimmedText) {
        out.push(finalTurnSignal(trimmedText, HARNESS, ts));
      }
    }

    if (!handled && rec.type === 'GENERIC' && rec.source === 'MODEL') {
      handled = true;
      const tool = pendingTools.shift() || 'unknown';
      const { error, errorText } = parseCliToolResultError(rec);
      const nr = {
        kind: 'tool_result',
        harness: HARNESS,
        ts,
        tool,
        error,
      };
      if (error && errorText) nr.error_text = errorText;
      out.push(nr);
    }

    if (!handled && (rec.type === 'EPHEMERAL_MESSAGE' || rec.type === 'SYSTEM_MESSAGE')) {
      handled = true;
      out.push({
        kind: 'scaffold',
        harness: HARNESS,
        ts,
        content_preview: (rec.content || '').slice(0, 80),
      });
    }

    if (!handled && rec.type === 'CONVERSATION_HISTORY') {
      handled = true;
      out.push({ kind: 'context_reset', harness: HARNESS, ts });
    }

    if (!handled && rec.type === 'ERROR_MESSAGE') {
      handled = true;
      const { errorText } = parseCliToolResultError(rec);
      const nr = { kind: 'tool_result', harness: HARNESS, ts, error: true, tool: 'unknown' };
      if (errorText) nr.error_text = errorText;
      out.push(nr);
    }

    if (!handled
        && rec.source === 'MODEL'
        && rec.type !== 'PLANNER_RESPONSE'
        && rec.status === 'DONE'
        && REC_TYPE_TO_TOOL[rec.type]) {
      handled = true;
      out.push({
        kind: 'tool_result',
        harness: HARNESS,
        ts,
        error: false,
        tool: REC_TYPE_TO_TOOL[rec.type],
      });
    }

    if (!handled
        && rec.source === 'MODEL'
        && rec.type !== 'PLANNER_RESPONSE'
        && rec.status === 'ERROR') {
      handled = true;
      const { errorText } = parseCliToolResultError(rec);
      const nr = {
        kind: 'tool_result',
        harness: HARNESS,
        ts,
        error: true,
        tool: REC_TYPE_TO_TOOL[rec.type] || 'unknown',
      };
      if (errorText) nr.error_text = errorText;
      out.push(nr);
    }

    if (!handled) {
      out.push({ kind: 'unknown_record', harness: HARNESS, ts, raw_type: rec.type });
    }
  }

  return out;
}
