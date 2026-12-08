/**
 * adapters/command-code.mjs
 *
 * Converts Command Code JSONL records → NormalizedRecord[].
 *
 * Two envelopes share one file layout (`~/.commandcode/projects/<project>/<session>.jsonl`):
 *
 *   Flat (through 2026-08-17):
 *     { role, content, gitBranch, timestamp, metadata }
 *     content blocks: text | reasoning | tool-call | tool-result
 *     tool fields: toolName, toolCallId; errors: output.type === 'error-text'
 *
 *   v3 (2026-08-17 →):
 *     { type: 'session', version, cwd } |
 *     { type: 'model_change', model } |
 *     { type: 'message', message: { role, content, meta }, usage, model, effort }
 *     content blocks: text | thinking | tool_use | tool_result
 *     tool fields: name, id / tool_use_id. No gitBranch on the record.
 *     usage: { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costUsd }
 *
 * inputTokens is the whole prompt for that request and cacheReadTokens is the
 * cached subset (Command Code's own ACP total is input + output; cache is not
 * added). Summing the full prompt recounts the same window every turn — one
 * local session summed to 8.7M input against a 105k window. The tokens NR
 * keeps output, cache writes, and the uncached remainder
 * (inputTokens − cacheRead − cacheWrite). cache_read stays 0 so the session
 * total does not recount the prefix.
 *
 * Titles stay in sibling .meta.json files (read by the analyzer).
 */

import { categorizeBash } from '../helpers/analyze-helpers.mjs';
import { isBashToolName } from '../action-keys.mjs';

const HARNESS = 'command-code';

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Per-request usage → summable token counters. See file header. */
function usageToTokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const cacheRead = num(usage.cacheReadTokens);
  const cacheWrite = num(usage.cacheWriteTokens);
  return {
    input: Math.max(0, num(usage.inputTokens) - cacheRead - cacheWrite),
    output: num(usage.outputTokens),
    cache_create: cacheWrite,
    cache_read: 0,
  };
}

/**
 * One logical message, whether the raw line is flat or a v3 envelope.
 * @returns {{ kind: 'session'|'model_change'|'message'|'unknown', ts: *, role?: string, content?: *, gitBranch?: string|null, model?: string|null, usage?: object|null, cwd?: string|null, version?: string|null, rawType?: string }}
 */
function envelope(rec) {
  const ts = rec?.timestamp ?? null;
  if (rec?.type === 'session') {
    return {
      kind: 'session', ts,
      cwd: rec.cwd || null,
      version: rec.version != null ? String(rec.version) : null,
    };
  }
  if (rec?.type === 'model_change') {
    return { kind: 'model_change', ts, model: rec.model || null };
  }
  if (rec?.type === 'message' && rec.message && typeof rec.message === 'object') {
    return {
      kind: 'message', ts,
      role: rec.message.role,
      content: rec.message.content,
      gitBranch: rec.gitBranch || null,
      model: rec.model || null,
      usage: rec.usage ?? null,
    };
  }
  if (rec?.role) {
    return {
      kind: 'message', ts,
      role: rec.role,
      content: rec.content,
      gitBranch: rec.gitBranch || null,
      model: null,
      usage: null,
    };
  }
  return { kind: 'unknown', ts, rawType: rec?.type || 'unrecognized' };
}

function extractUserText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(b => b && b.type === 'text').map(b => b.text || '').join(' ');
}

function stripFirstUserMessage(text) {
  return text
    .replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ').trim();
}

function blocksOf(content) {
  return Array.isArray(content) ? content.filter(b => b && typeof b === 'object') : [];
}

function toolId(block) {
  return block.toolCallId || block.id || block.tool_use_id || undefined;
}

/** file_path is what the reducer and the tool_call pulse both read. */
function toolInput(block) {
  const src = block.input && typeof block.input === 'object' ? block.input : {};
  const filePath = src.file_path ?? src.path ?? src.filePath ?? src.absolutePath ?? src.AbsolutePath ?? null;
  if (filePath && src.file_path == null) return { ...src, file_path: filePath };
  return src;
}

function toolError(block) {
  if (block.output?.type === 'error-text') {
    const error_text = String(block.output.value || '').trim().slice(0, 300) || undefined;
    return { error: true, error_text };
  }
  if (block.is_error) {
    const raw = Array.isArray(block.content)
      ? block.content.map(b => b?.text || '').join(' ')
      : String(block.content || '');
    return { error: true, error_text: raw.trim().slice(0, 300) || undefined };
  }
  return { error: false };
}

function isToolResult(block) {
  return block.type === 'tool-result' || block.type === 'tool_result';
}

function isToolCall(block) {
  return block.type === 'tool-call' || block.type === 'tool_use';
}

function isThinking(block) {
  return block.type === 'reasoning' || block.type === 'thinking';
}

function thinkingText(block) {
  if (typeof block.thinking === 'string') return block.thinking;
  if (typeof block.text === 'string') return block.text;
  return undefined;
}

/**
 * @param {object[]} records — raw Command Code JSONL records (flat or v3)
 * @returns {object[]} NormalizedRecord[]
 */
export function recordsToNormalized(records) {
  const out = [];
  let firstUserSeen = false;
  let lastBranch = null;
  /** @type {Map<string, string>} tool id → name, so v3 results (no name) keep the call's tool */
  const namesById = new Map();

  function remember(block) {
    const id = toolId(block);
    const named = block.toolName || block.name;
    if (id && named) namesById.set(id, named);
    return named || (id && namesById.get(id)) || 'unknown';
  }

  function pushToolResult(block, ts) {
    const nr = {
      kind: 'tool_result', harness: HARNESS, ts,
      tool: remember(block),
      tool_id: toolId(block),
      ...toolError(block),
    };
    if (!nr.error) delete nr.error_text;
    out.push(nr);
  }

  for (const rec of records) {
    const env = envelope(rec);
    const ts = env.ts;

    if (env.kind === 'session') {
      const meta = { kind: 'session_meta', harness: HARNESS, ts };
      if (env.cwd) meta.cwd = env.cwd;
      if (env.version) meta.version = env.version;
      if (meta.cwd || meta.version) out.push(meta);
      continue;
    }

    if (env.kind === 'model_change') {
      if (env.model) {
        out.push({ kind: 'session_meta', harness: HARNESS, ts, model: env.model, overwrite: true });
      }
      continue;
    }

    if (env.kind === 'unknown') {
      out.push({ kind: 'unknown_record', harness: HARNESS, ts, raw_type: env.rawType });
      continue;
    }

    if (env.gitBranch && env.gitBranch !== lastBranch) {
      if (lastBranch !== null) {
        out.push({ kind: 'branch_change', harness: HARNESS, ts, branch: env.gitBranch });
      }
      lastBranch = env.gitBranch;
    }

    const blocks = blocksOf(env.content);

    if (env.role === 'user') {
      const text = extractUserText(env.content);
      let userText = null;
      if (!firstUserSeen) {
        const stripped = stripFirstUserMessage(text);
        if (stripped.length >= 8) {
          userText = stripped;
          firstUserSeen = true;
        }
      }
      const displayText = text ? text.trim().slice(0, 500) || null : null;
      out.push({
        kind: 'user_turn', harness: HARNESS, ts, text: userText,
        display_text: displayText,
        branch: env.gitBranch || null,
      });
      for (const block of blocks) {
        if (isToolResult(block)) pushToolResult(block, ts);
      }
    }

    if (env.role === 'assistant') {
      out.push({
        kind: 'assistant_turn', harness: HARNESS, ts,
        model: env.model || null,
        stop_reason: null,
        ...(env.model ? { overwrite: true } : {}),
      });

      const tokens = usageToTokens(env.usage);
      if (tokens) out.push({ kind: 'tokens', harness: HARNESS, ts, tokens });

      for (const block of blocks) {
        if (isThinking(block)) {
          const text = thinkingText(block);
          const cb = { kind: 'content_block', harness: HARNESS, ts, block_type: 'thinking' };
          if (text) cb.text = text;
          out.push(cb);
          continue;
        }
        if (block.type === 'text') {
          out.push({ kind: 'content_block', harness: HARNESS, ts, block_type: 'text', text: block.text });
          continue;
        }
        if (isToolCall(block)) {
          const name = remember(block);
          const input = toolInput(block);
          const category = isBashToolName(name) ? categorizeBash(input.command) : null;
          out.push({ kind: 'content_block', harness: HARNESS, ts, block_type: 'tool_use' });
          out.push({
            kind: 'tool_use', harness: HARNESS, ts,
            tool: name, category,
            tool_id: toolId(block),
            input,
          });
          continue;
        }
        out.push({
          kind: 'content_block', harness: HARNESS, ts,
          block_type: block.type || 'unknown',
        });
      }
    }

    if (env.role === 'tool') {
      for (const block of blocks) {
        if (isToolResult(block)) pushToolResult(block, ts);
      }
    }
  }

  return out;
}
