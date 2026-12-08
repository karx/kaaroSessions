/**
 * hooks/helpers/antigravity-cli-helpers.mjs
 *
 * Helpers for Antigravity CLI (~/.gemini/antigravity-cli/) transcripts,
 * workspace URI decoding, and optional sidecar metadata readers
 * (conversation_summaries.db + history.jsonl).
 */

import fs from 'fs';
import {
  parseArgValue,
  deriveAntigravityProjectId,
  deriveAntigravityLabel,
  extractModelChange,
  extractUserMessage,
  extractAiTitle,
  REC_TYPE_TO_TOOL,
} from './antigravity-helpers.mjs';

export {
  parseArgValue,
  deriveAntigravityProjectId,
  deriveAntigravityLabel,
  extractModelChange,
  extractUserMessage,
  extractAiTitle,
  REC_TYPE_TO_TOOL,
};

const CLI_FILE_TOOLS = new Set([
  'read_file', 'write_file', 'edit_file',
  'view_file', 'write_to_file', 'replace_file_content', 'multi_replace_file_content',
]);

/**
 * Decode a single file:// URI (or JSON array string of URIs from
 * conversation_summaries.workspace_uris) into a local filesystem path.
 */
export function workspaceUriToPath(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let uri = raw.trim();
  if (!uri) return null;

  if (uri.startsWith('[')) {
    try {
      const parsed = JSON.parse(uri);
      if (Array.isArray(parsed) && typeof parsed[0] === 'string') uri = parsed[0];
      else return null;
    } catch {
      return null;
    }
  }

  if (!uri.startsWith('file://')) return uri;
  try {
    const decoded = decodeURIComponent(uri.slice('file://'.length));
    // Windows file:///D:/path → D:/path; POSIX file:///Users/… → /Users/…
    if (/^\/[A-Za-z]:\//.test(decoded)) return decoded.slice(1);
    return decoded || null;
  } catch {
    return null;
  }
}

/**
 * Clean full user prompt text for display_text (keeps short prompts like "yes"
 * or "ok" that extractUserMessage filters out for first_user_message).
 */
export function extractCliDisplayText(content) {
  if (!content || typeof content !== 'string') return null;
  const reqMatch = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  const text = reqMatch ? reqMatch[1] : content;
  const stripped = text
    .replace(/<[A-Z_]+>[\s\S]*?<\/[A-Z_]+>/g, '')
    .replace(/<[A-Z_]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || null;
}

function cwdFromCliToolCall(tc) {
  const name = tc.name || '';
  const args = tc.args || {};

  if (name === 'run_command') {
    return parseArgValue(args.Cwd) || null;
  }
  if (name === 'list_dir') {
    return parseArgValue(args.DirectoryPath) || null;
  }
  if (CLI_FILE_TOOLS.has(name)) {
    const raw = parseArgValue(args.Path || args.AbsolutePath || args.TargetFile);
    if (!raw) return null;
    const norm = raw.replace(/\\/g, '/');
    return norm.substring(0, norm.lastIndexOf('/')) || null;
  }
  return null;
}

/**
 * Fallback workspace detector from tool call paths when sidecar metadata
 * (conversation_summaries.db / history.jsonl) has no workspace entry.
 */
export function detectCliWorkspace(records) {
  const counts = {};
  for (const rec of records || []) {
    if (rec.type !== 'PLANNER_RESPONSE') continue;
    for (const tc of (rec.tool_calls || [])) {
      const cwd = cwdFromCliToolCall(tc);
      if (cwd) counts[cwd] = (counts[cwd] || 0) + 1;
    }
  }
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Inspect a CLI tool-result record (GENERIC / ERROR_MESSAGE / status ERROR)
 * for failure signals. Non-zero shell exit codes in GENERIC records report
 * status: "DONE" with "Command exited with code <N>." in content.
 *
 * @returns {{ error: boolean, errorText: string|null }}
 */
export function parseCliToolResultError(rec) {
  const content = typeof rec.content === 'string' ? rec.content : '';
  if (rec.type === 'ERROR_MESSAGE' || rec.status === 'ERROR') {
    return { error: true, errorText: content.trim().slice(0, 300) || null };
  }
  const exitMatch = content.match(/Command exited with code (\d+)\./);
  if (exitMatch && exitMatch[1] !== '0') {
    const summaryLine = content
      .split(/\r?\n/)
      .map(l => l.trim())
      .find(l => l.startsWith('Command exited with code')) || exitMatch[0];
    return { error: true, errorText: summaryLine.slice(0, 300) };
  }
  return { error: false, errorText: null };
}

/**
 * Read optional conversation summaries from ~/.gemini/antigravity-cli/conversation_summaries.db.
 * Zero-dep via node:sqlite (Node >=22.5); returns {} on any failure.
 */
export function readConversationSummaries(dbPath) {
  try {
    if (!dbPath || !fs.existsSync(dbPath)) return {};
    const { DatabaseSync } = process.getBuiltinModule?.('node:sqlite') ?? {};
    if (!DatabaseSync) return {};
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const rows = db.prepare(
        'SELECT conversation_id, title, preview, workspace_uris, parent_conversation_id, app_data_dir FROM conversation_summaries'
      ).all();
      const out = {};
      for (const row of rows) {
        if (!row?.conversation_id) continue;
        out[row.conversation_id] = {
          title: row.title || null,
          preview: row.preview || null,
          cwd: workspaceUriToPath(row.workspace_uris),
          parent_conversation_id: row.parent_conversation_id || null,
          app_data_dir: row.app_data_dir || null,
        };
      }
      return out;
    } finally {
      db.close();
    }
  } catch {
    return {};
  }
}

/**
 * Read optional conversationId → workspace map from ~/.gemini/antigravity-cli/history.jsonl.
 * Returns {} on missing or unreadable file.
 */
export function readHistoryWorkspaces(historyPath) {
  try {
    if (!historyPath || !fs.existsSync(historyPath)) return {};
    const raw = fs.readFileSync(historyPath, 'utf8');
    const out = {};
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line);
        if (entry?.conversationId && typeof entry.workspace === 'string' && entry.workspace) {
          out[entry.conversationId] = entry.workspace;
        }
      } catch {
        // skip malformed line
      }
    }
    return out;
  } catch {
    return {};
  }
}
