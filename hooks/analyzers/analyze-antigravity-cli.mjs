#!/usr/bin/env node
/**
 * hooks/analyzers/analyze-antigravity-cli.mjs
 *
 * Parser adapter for Google Antigravity CLI session logs.
 * Reads ~/.gemini/antigravity-cli/brain/<conversationId>/.system_generated/logs/
 * (transcript.jsonl preferred, fallback to transcript_full.jsonl / overview.txt)
 * enriched with optional sibling conversation_summaries.db + history.jsonl for
 * authoritative titles and workspace attribution.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enrichSession } from '../enrich-session.mjs';
import { buildSessionsOutput } from '../../surface/analyze-orchestrator.mjs';
import { recordsToNormalized } from '../adapters/antigravity-cli.mjs';
import { reduceSession } from '../session-reducer.mjs';
import { parseJsonlFile } from '../jsonl-io.mjs';
import { walkSessions, dirNames } from '../scan-walk.mjs';
import { ANTIGRAVITY_CLI_BRAIN_ROOT } from '../harness-paths.mjs';
import {
  deriveAntigravityProjectId,
  deriveAntigravityLabel,
  detectCliWorkspace,
  extractAiTitle,
  readConversationSummaries,
  readHistoryWorkspaces,
} from '../helpers/antigravity-cli-helpers.mjs';

export { ANTIGRAVITY_CLI_BRAIN_ROOT };

const OUT_FILE = path.join(process.cwd(), 'sessions-data.json');

function deriveCliProjectId(cwd) {
  if (!cwd) return 'antigravity-cli-unknown';
  return deriveAntigravityProjectId(cwd);
}

function loadSidecarMeta(brainDir) {
  const cliRoot = path.dirname(brainDir);
  const summaries = readConversationSummaries(path.join(cliRoot, 'conversation_summaries.db'));
  const historyWorkspaces = readHistoryWorkspaces(path.join(cliRoot, 'history.jsonl'));
  return { summaries, historyWorkspaces };
}

function resolveSessionMeta(conversationId, sidecar) {
  const summary = sidecar?.summaries?.[conversationId] || null;
  const historyCwd = sidecar?.historyWorkspaces?.[conversationId] || null;
  return {
    title: summary?.title || summary?.preview || null,
    cwd: summary?.cwd || historyCwd || null,
  };
}

function applyCliWorkspaceAndTimestamps(session, records, meta = {}) {
  for (const rec of records) {
    const ts = rec.created_at;
    if (!ts) continue;
    if (!session.first_timestamp || ts < session.first_timestamp) session.first_timestamp = ts;
    if (!session.last_timestamp  || ts > session.last_timestamp)  session.last_timestamp  = ts;
  }

  const cwd = meta.cwd || detectCliWorkspace(records);
  session.cwd           = cwd;
  session.project_id    = deriveCliProjectId(cwd);
  session.project_label = deriveAntigravityLabel(cwd);

  if (session.first_timestamp && session.last_timestamp) {
    session.duration_ms =
      new Date(session.last_timestamp).getTime() -
      new Date(session.first_timestamp).getTime();
  }
}

/**
 * Parse Antigravity CLI transcript records for a single session.
 * @param {object[]} records
 * @param {string} sessionId
 * @param {{ title?: string|null, cwd?: string|null }} [meta]
 */
export function parseAntigravityCliRecords(records, sessionId, meta = {}) {
  const session = reduceSession(recordsToNormalized(records), {
    session_id:    sessionId,
    project_id:    null,
    project_label: null,
    harness:       'antigravity-cli',
    capabilities:  { size_proxy: 'tokens_work' },
  });
  session.ai_title = meta.title || extractAiTitle(records);
  applyCliWorkspaceAndTimestamps(session, records, meta);
  return session;
}

/**
 * Read one Antigravity CLI transcript file for `/api/trace` (registry readSessionRecords).
 * Looks up optional title in sibling conversation_summaries.db, falling back to first prompt.
 */
export function readAntigravityCliSession(filePath) {
  const { records } = parseJsonlFile(filePath);
  // <cliRoot>/brain/<conversationId>/.system_generated/logs/<file>
  const logsDir = path.dirname(filePath);
  const sysGenDir = path.dirname(logsDir);
  const convDir = path.dirname(sysGenDir);
  const brainDir = path.dirname(convDir);
  const conversationId = path.basename(convDir);
  const cliRoot = path.dirname(brainDir);

  const summaries = readConversationSummaries(path.join(cliRoot, 'conversation_summaries.db'));
  const summary = summaries[conversationId];
  const ai_title = summary?.title || summary?.preview || extractAiTitle(records);

  return {
    records,
    traceOpts: { ai_title },
  };
}

/**
 * Analyze a single Antigravity CLI conversation directory under `brainDir`.
 */
export function analyzeAntigravityCliSession(conversationId, brainDir, sidecar = null) {
  const sessionDir = path.join(brainDir, conversationId, '.system_generated', 'logs');
  const candidates = [
    path.join(sessionDir, 'transcript.jsonl'),
    path.join(sessionDir, 'transcript_full.jsonl'),
    path.join(sessionDir, 'overview.txt'),
  ];
  const logPath = candidates.find(p => fs.existsSync(p));
  if (!logPath) return null;

  const { records, sizeBytes } = parseJsonlFile(logPath);
  if (records.length === 0) return null;

  const meta = resolveSessionMeta(conversationId, sidecar ?? loadSidecarMeta(brainDir));
  const session = parseAntigravityCliRecords(records, conversationId, meta);
  session.file_size_bytes = sizeBytes;
  session.source = 'antigravity-cli';
  enrichSession(session);
  return session;
}

/**
 * Scan all Antigravity CLI conversations. Returns null if brain root is absent.
 */
export function scanAntigravityCliSessions(brainDir = ANTIGRAVITY_CLI_BRAIN_ROOT) {
  if (!fs.existsSync(brainDir)) return null;
  const sidecar = loadSidecarMeta(brainDir);
  return walkSessions(brainDir, 'antigravity-cli', function* (entries) {
    for (const conversationId of dirNames(entries, { skipHidden: true })) {
      yield {
        id: conversationId,
        analyze: () => analyzeAntigravityCliSession(conversationId, brainDir, sidecar),
      };
    }
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────

function main() {
  const result = scanAntigravityCliSessions();
  if (!result) {
    console.error(`Antigravity CLI brain directory not found: ${ANTIGRAVITY_CLI_BRAIN_ROOT}`);
    process.exit(1);
  }

  console.log('Scanning', ANTIGRAVITY_CLI_BRAIN_ROOT, '...');
  for (const session of result.sessions) {
    console.log(`  ${session.session_id.slice(0, 8)}: ${session.user_turns}u/${session.assistant_turns}a turns  [${session.project_label}]`);
  }

  const output = buildSessionsOutput([result]);
  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2), 'utf8');

  const t = output.rollup.tokens;
  const total = t.input + t.cache_create + t.cache_read + t.output;
  console.log(`\nSessions: ${output.sessions.length}  Projects: ${output.projects.length}  Tokens: ${total.toLocaleString()}`);
  console.log(`Output: ${OUT_FILE}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
