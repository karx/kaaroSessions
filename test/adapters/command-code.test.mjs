/**
 * test/adapters/command-code.test.mjs → hooks/adapters/command-code.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsToNormalized } from '../../hooks/adapters/command-code.mjs';
import { reconstructTraceFromNRs } from '../../hooks/trace-tree.mjs';
import { reduceSession } from '../../hooks/session-reducer.mjs';
import { normRecordsToPulses } from '../../hooks/pulse-transformer.mjs';
import { getHarness } from '../../hooks/registry.mjs';
import { validateNormalizedRecord } from '../../hooks/normalized-record.mjs';

test('reasoning blocks map to content_block thinking (not raw reasoning)', () => {
  const nrs = recordsToNormalized([{
    id: 'a1', timestamp: 't1', sessionId: 's1', parentId: null,
    role: 'assistant', gitBranch: 'main',
    content: [
      { type: 'reasoning', text: 'planning the edit' },
      { type: 'text', text: 'I will open the file.' },
      { type: 'tool-call', toolCallId: 'c1', toolName: 'read_file', input: { absolutePath: '/a.mjs' } },
    ],
  }]);
  const blocks = nrs.filter(r => r.kind === 'content_block');
  assert.ok(blocks.some(b => b.block_type === 'thinking'), 'reasoning → thinking');
  assert.ok(!blocks.some(b => b.block_type === 'reasoning'), 'no raw reasoning block_type');
  assert.ok(blocks.some(b => b.block_type === 'tool_use'), 'tool-call → tool_use (duplicate of tool_use NR)');
  assert.ok(!blocks.some(b => b.block_type === 'tool-call'), 'no raw tool-call block_type');
  assert.ok(blocks.some(b => b.block_type === 'text' && b.text.includes('open the file')));

  const tree = reconstructTraceFromNRs(nrs);
  const asst = tree.segments[0].turns.find(t => t.role === 'assistant');
  assert.equal(asst.has_thinking, true);
  assert.equal(asst.text, 'I will open the file.');
  assert.equal(tree.segments[0].thinking_count, 1);
});

test('hybrid user text + tool-result keeps display_text', () => {
  const nrs = recordsToNormalized([{
    id: 'u2', timestamp: 't4', sessionId: 's1', parentId: 't1',
    role: 'user', gitBranch: 'feat/auth',
    content: [
      { type: 'text', text: 'Also add test coverage please' },
      { type: 'tool-result', toolCallId: 'call_1', toolName: 'read_file',
        output: { type: 'text', value: 'ok' } },
    ],
  }]);
  const ut = nrs.find(r => r.kind === 'user_turn');
  assert.equal(ut.display_text, 'Also add test coverage please');
  assert.ok(nrs.some(r => r.kind === 'tool_result' && r.tool_id === 'call_1'));
});

test('tool-result-only user carries no display_text', () => {
  const nrs = recordsToNormalized([{
    id: 'u3', timestamp: 't5', sessionId: 's1', parentId: 'a1',
    role: 'user', gitBranch: 'main',
    content: [
      { type: 'tool-result', toolCallId: 'c2', toolName: 'shell_command',
        output: { type: 'text', value: 'done' } },
    ],
  }]);
  const ut = nrs.find(r => r.kind === 'user_turn');
  assert.equal(ut.display_text, null);
});

// v3 (2026-08-17 →): nested { type: session|message|model_change } envelope.
// inputTokens is the whole prompt; cacheReadTokens is the cached subset.
const V3 = [
  { type: 'session', version: 3, id: 's3', timestamp: '2026-12-05T16:25:12.407Z', cwd: '/src/kaaroSessions' },
  { type: 'message', id: 'u1', parentId: null, timestamp: '2026-12-05T16:28:58.931Z',
    message: { role: 'user', content: [{ type: 'text', text: 'check the latest command code sessions' }], meta: {} } },
  { type: 'message', id: 'a1', parentId: 'u1', timestamp: '2026-12-05T16:29:01.000Z',
    message: {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'Look at the transcript directory first.', signature: '' },
        { type: 'text', text: 'I will list the session files.' },
        { type: 'tool_use', id: 'call_1', name: 'shell_command', input: { command: 'git status', description: 'branch' } },
        { type: 'tool_use', id: 'call_2', name: 'write_file', input: { file_path: '/src/kaaroSessions/notes.md', content: 'x' } },
      ],
      meta: {},
    },
    usage: { inputTokens: 36585, outputTokens: 58, cacheReadTokens: 36544, cacheWriteTokens: 0, costUsd: 0.01 },
    model: 'zai-org/GLM-5.3', effort: 'high' },
  { type: 'message', id: 'u2', parentId: 'a1', timestamp: '2026-12-05T16:29:02.000Z',
    message: { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'call_1', content: [{ type: 'text', text: 'On branch main' }] },
      { type: 'tool_result', tool_use_id: 'call_2', content: [{ type: 'text', text: 'wrote notes.md' }] },
    ], meta: {} } },
  { type: 'model_change', id: 'mc', parentId: 'u2', timestamp: '2026-12-05T16:30:00.000Z', model: 'deepseek/deepseek-v4-pro' },
  { type: 'message', id: 'a2', parentId: 'mc', timestamp: '2026-12-05T16:30:05.000Z',
    message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }], meta: {} },
    usage: { inputTokens: 37000, outputTokens: 4, cacheReadTokens: 36800, cacheWriteTokens: 12 },
    model: 'deepseek/deepseek-v4-pro' },
  { type: 'future_widget', id: 'x', timestamp: '2026-12-05T16:30:06.000Z' },
];

test('v3 envelope yields turns, tools, thinking, and summable tokens', () => {
  const nrs = recordsToNormalized(V3);
  for (const nr of nrs) {
    const { ok, errors } = validateNormalizedRecord(nr);
    assert.ok(ok, `${nr.kind}: ${errors.join('; ')}`);
  }

  const user = nrs.find(r => r.kind === 'user_turn' && r.display_text);
  assert.equal(user.display_text, 'check the latest command code sessions');
  assert.equal(user.text, 'check the latest command code sessions');

  const toolOnly = nrs.filter(r => r.kind === 'user_turn' && r.display_text == null);
  assert.equal(toolOnly.length, 1);

  const thinking = nrs.find(r => r.kind === 'content_block' && r.block_type === 'thinking');
  assert.equal(thinking.text, 'Look at the transcript directory first.');
  assert.ok(!nrs.some(r => r.block_type === 'reasoning' || r.block_type === 'thinking' && r.kind !== 'content_block'));

  const shell = nrs.find(r => r.kind === 'tool_use' && r.tool === 'shell_command');
  assert.equal(shell.tool_id, 'call_1');
  assert.equal(shell.category, 'git');
  assert.equal(shell.input.command, 'git status');

  const write = nrs.find(r => r.kind === 'tool_use' && r.tool === 'write_file');
  assert.equal(write.input.file_path, '/src/kaaroSessions/notes.md');

  const results = nrs.filter(r => r.kind === 'tool_result');
  assert.deepEqual(results.map(r => r.tool), ['shell_command', 'write_file']);
  assert.equal(results[0].tool_id, 'call_1');

  const tokens = nrs.filter(r => r.kind === 'tokens');
  assert.deepEqual(tokens[0].tokens, { input: 41, output: 58, cache_create: 0, cache_read: 0 });
  // second request: 37000 - 36800 - 12 = 188 uncached, cache write kept
  assert.deepEqual(tokens[1].tokens, { input: 188, output: 4, cache_create: 12, cache_read: 0 });

  const meta = nrs.filter(r => r.kind === 'session_meta');
  assert.equal(meta[0].cwd, '/src/kaaroSessions');
  assert.equal(meta[0].version, '3');
  assert.equal(meta[1].model, 'deepseek/deepseek-v4-pro');

  assert.ok(nrs.some(r => r.kind === 'unknown_record' && r.raw_type === 'future_widget'));

  const tree = reconstructTraceFromNRs(nrs);
  const asst = tree.segments[0].turns.find(t => t.role === 'assistant');
  assert.equal(asst.has_thinking, true);
  assert.equal(asst.text, 'I will list the session files.');
});

test('v3 session reduces to visible turns, files, and output — not the prompt window', () => {
  const session = reduceSession(recordsToNormalized(V3), {
    session_id: 's3', project_id: 'users-arshigoyal-kaaro-src-kaaro-sessions',
    project_label: 'kaaro-sessions', harness: 'command-code',
    capabilities: { size_proxy: 'tokens_work' },
  });
  assert.equal(session.user_turns, 2);
  assert.equal(session.assistant_turns, 2);
  assert.equal(session.tool_calls, 2);
  assert.equal(session.first_user_message, 'check the latest command code sessions');
  assert.equal(session.model, 'deepseek/deepseek-v4-pro');
  assert.equal(session.cwd, '/src/kaaroSessions');
  assert.equal(session.tokens.input, 41 + 188);
  assert.equal(session.tokens.output, 62);
  assert.equal(session.tokens.cache_read, 0);
  assert.equal(session.tokens.cache_create, 12);
  assert.equal(session.file_ops['/src/kaaroSessions/notes.md'].write, 1);
  assert.equal(session.bash_categories.git, 1);
  assert.equal(session.tools.shell_command.calls, 1);
});

test('v3 pulses carry tool calls and output tokens for Mission Control', () => {
  const caps = getHarness('command-code').capabilities;
  assert.equal(caps.tokens, true);
  assert.equal(caps.size_proxy, 'tokens_work');
  const pulses = normRecordsToPulses(recordsToNormalized(V3), {
    session_id: 's3', slug: 's3', project_label: 'kaaro-sessions', harness: 'command-code',
  }, caps);
  const events = pulses.map(p => p.event);
  assert.ok(events.includes('human_turn'));
  assert.ok(events.includes('tool_call'));
  assert.ok(events.includes('tokens'));
  assert.ok(events.includes('thinking'));
  assert.ok(events.includes('words'));
  const shell = pulses.find(p => p.event === 'tool_call' && p.data.tool === 'shell_command');
  assert.equal(shell.data.key, 'bash_git');
  const tok = pulses.find(p => p.event === 'tokens');
  assert.equal(tok.data.output, 58);
  assert.equal(tok.data.input, 41);
  assert.equal(tok.data.cache_read, 0);
});

test('flat file tools still credit file_ops via absolutePath and filePath', () => {
  const nrs = recordsToNormalized([
    { role: 'assistant', timestamp: 't', gitBranch: 'main', content: [
      { type: 'tool-call', toolCallId: 'r', toolName: 'read_file', input: { absolutePath: '/src/a.mjs' } },
      { type: 'tool-call', toolCallId: 'e', toolName: 'edit_file', input: { filePath: '/src/b.mjs', oldValue: 'a', newValue: 'b' } },
    ] },
  ]);
  const session = reduceSession(nrs, {
    session_id: 'old', project_id: 'p', project_label: 'p', harness: 'command-code',
    capabilities: { size_proxy: 'tokens_work' },
  });
  assert.equal(session.file_ops['/src/a.mjs'].read, 1);
  assert.equal(session.file_ops['/src/b.mjs'].edit, 1);
  assert.equal(session.tool_calls, 2);
});
