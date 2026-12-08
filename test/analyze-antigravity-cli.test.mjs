import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  workspaceUriToPath,
  readConversationSummaries,
  readHistoryWorkspaces,
  detectCliWorkspace,
} from '../hooks/helpers/antigravity-cli-helpers.mjs';
import {
  parseAntigravityCliRecords,
  analyzeAntigravityCliSession,
  scanAntigravityCliSessions,
  readAntigravityCliSession,
} from '../hooks/analyzers/analyze-antigravity-cli.mjs';

const SESSION_ID = 'd8c1eb03-3545-4078-a163-fd186cc5dbe5';

function makeTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kaaro-ag-cli-'));
}

test('workspaceUriToPath — decodes POSIX, Windows, and percent-encoded file URIs', () => {
  assert.equal(workspaceUriToPath('file:///Users/dev/src/kaaroSessions'), '/Users/dev/src/kaaroSessions');
  assert.equal(workspaceUriToPath('file:///D:/src/kaaroSessions'), 'D:/src/kaaroSessions');
  assert.equal(workspaceUriToPath('file:///Users/dev/my%20repo'), '/Users/dev/my repo');
  assert.equal(workspaceUriToPath('["file:///Users/dev/src/app"]'), '/Users/dev/src/app');
  assert.equal(workspaceUriToPath(''), null);
  assert.equal(workspaceUriToPath(null), null);
});

test('detectCliWorkspace — infers workspace from Path, Cwd, and DirectoryPath', () => {
  const records = [
    {
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-08T15:59:03Z',
      tool_calls: [
        { name: 'read_file', args: { Path: '"/Users/dev/src/app/README.md"' } },
        { name: 'edit_file', args: { Path: '"/Users/dev/src/app/index.mjs"' } },
        { name: 'write_file', args: { Path: '"/Users/dev/src/other/notes.md"' } },
      ],
    },
  ];
  assert.equal(detectCliWorkspace(records), '/Users/dev/src/app');
  assert.equal(detectCliWorkspace([]), null);
});

test('readHistoryWorkspaces — reads conversationId → workspace map and degrades gracefully', () => {
  const dir = makeTempRoot();
  try {
    const histPath = path.join(dir, 'history.jsonl');
    fs.writeFileSync(histPath, [
      JSON.stringify({ display: 'prompt 1', timestamp: 1, workspace: '/Users/dev/src/repoA' }),
      JSON.stringify({ display: 'prompt 1', timestamp: 1, workspace: '/Users/dev/src/repoA', conversationId: SESSION_ID }),
      '{bad json',
    ].join('\n'), 'utf8');

    const map = readHistoryWorkspaces(histPath);
    assert.equal(map[SESSION_ID], '/Users/dev/src/repoA');
    assert.deepEqual(readHistoryWorkspaces(path.join(dir, 'missing.jsonl')), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('readConversationSummaries — reads SQLite conversation_summaries table when node:sqlite is available', () => {
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite?.DatabaseSync) return; // skip cleanly on older Node

  const dir = makeTempRoot();
  try {
    const dbPath = path.join(dir, 'conversation_summaries.db');
    const db = new sqlite.DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        preview TEXT NOT NULL DEFAULT '',
        workspace_uris TEXT NOT NULL DEFAULT '',
        parent_conversation_id TEXT NOT NULL DEFAULT '',
        app_data_dir TEXT NOT NULL DEFAULT ''
      );
    `);
    db.prepare(`
      INSERT INTO conversation_summaries
        (conversation_id, title, preview, workspace_uris, parent_conversation_id, app_data_dir)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      SESSION_ID,
      'Antigravity CLI Harness Support',
      'Antigravity CLI Harness Support',
      '["file:///Users/dev/src/kaaroSessions"]',
      '',
      'antigravity-cli',
    );
    db.close();

    const summaries = readConversationSummaries(dbPath);
    assert.equal(summaries[SESSION_ID].title, 'Antigravity CLI Harness Support');
    assert.equal(summaries[SESSION_ID].cwd, '/Users/dev/src/kaaroSessions');
    assert.equal(summaries[SESSION_ID].app_data_dir, 'antigravity-cli');
    assert.deepEqual(readConversationSummaries(path.join(dir, 'missing.db')), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parseAntigravityCliRecords — uses sidecar title/cwd and computes tokens + duration', () => {
  const records = [
    {
      step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE',
      created_at: '2026-12-08T15:59:00Z',
      content: '<USER_REQUEST>\nBuild the new CLI harness adapter\n</USER_REQUEST>',
    },
    {
      step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
      created_at: '2026-12-08T15:59:10Z',
      model: 'gemini-4-neon-high',
      input_tokens: 1000,
      cache_read_tokens: 4000,
      output_tokens: 250,
      content: 'Implemented the adapter.',
      tool_calls: [{ name: 'read_file', args: { Path: '"/Users/dev/src/other/foo.mjs"' } }],
    },
  ];

  const session = parseAntigravityCliRecords(records, SESSION_ID, {
    title: 'Authoritative DB Title',
    cwd: '/Users/dev/src/kaaroSessions',
  });

  assert.equal(session.harness, 'antigravity-cli');
  assert.equal(session.size_proxy, 'tokens_work');
  assert.equal(session.ai_title, 'Authoritative DB Title');
  assert.equal(session.cwd, '/Users/dev/src/kaaroSessions');
  assert.equal(session.project_id, 'Users-dev-src-kaaroSessions');
  assert.equal(session.project_label, 'kaaroSessions');
  assert.equal(session.duration_ms, 10000);
  assert.deepEqual(session.tokens, { input: 1000, output: 250, cache_create: 0, cache_read: 4000 });
});

test('scanAntigravityCliSessions & readAntigravityCliSession — scans temp antigravity-cli tree', () => {
  const root = makeTempRoot();
  const brainDir = path.join(root, 'brain');
  const logsDir = path.join(brainDir, SESSION_ID, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const transcriptPath = path.join(logsDir, 'transcript.jsonl');
  fs.writeFileSync(transcriptPath, [
    JSON.stringify({
      step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE',
      created_at: '2026-12-08T15:59:00Z',
      content: '<USER_REQUEST>\nInspect the session pipeline\n</USER_REQUEST>',
    }),
    JSON.stringify({
      step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
      created_at: '2026-12-08T15:59:05Z',
      model: 'gemini-4-neon-high',
      input_tokens: 500, cache_read_tokens: 1500, output_tokens: 120,
      content: 'Pipeline inspected.',
      tool_calls: [],
    }),
  ].join('\n'), 'utf8');

  fs.writeFileSync(
    path.join(root, 'history.jsonl'),
    JSON.stringify({ conversationId: SESSION_ID, workspace: '/Users/dev/src/kaaroSessions', display: 'Inspect' }) + '\n',
    'utf8',
  );

  try {
    const scanned = scanAntigravityCliSessions(brainDir);
    assert.ok(scanned);
    assert.equal(scanned.harness, 'antigravity-cli');
    assert.equal(scanned.sessions.length, 1);

    const s = scanned.sessions[0];
    assert.equal(s.session_id, SESSION_ID);
    assert.equal(s.project_label, 'kaaroSessions');
    assert.equal(s.tokens.output, 120);
    assert.equal(s.tokens.cache_read, 1500);
    assert.equal(s.ai_title, 'Inspect the session pipeline');

    // Direct single-session read (trace path)
    const read = readAntigravityCliSession(transcriptPath);
    assert.equal(read.records.length, 2);
    assert.equal(read.traceOpts.ai_title, 'Inspect the session pipeline');

    // Absent root returns null
    assert.equal(scanAntigravityCliSessions(path.join(root, 'nonexistent')), null);

    // Brain dir with no logs returns null for single session
    fs.mkdirSync(path.join(brainDir, 'empty-session'), { recursive: true });
    assert.equal(analyzeAntigravityCliSession('empty-session', brainDir), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
