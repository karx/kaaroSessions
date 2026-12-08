import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsToNormalized } from '../../hooks/adapters/antigravity-cli.mjs';
import { reduceSession } from '../../hooks/session-reducer.mjs';
import { enrichSession } from '../../hooks/enrich-session.mjs';

const SESSION_ID = 'd8c1eb03-3545-4078-a163-fd186cc5dbe5';

const GOLDEN_RECORDS = [
  {
    step_index: 0,
    source: 'USER_EXPLICIT',
    type: 'USER_INPUT',
    status: 'DONE',
    created_at: '2026-12-08T15:59:02Z',
    content: '<USER_REQUEST>\nAdd antigravity-cli harness support\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-12-08T21:29:02+05:30.\n</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>\nThe user changed setting `Model Selection` from None to Gemini 4 Neon (High). No need to comment.\n</USER_SETTINGS_CHANGE>',
  },
  {
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T15:59:03Z',
    model: 'gemini-4-neon-high',
    input_tokens: 9958,
    cache_read_tokens: 0,
    output_tokens: 161,
    thinking: 'Let me inspect the repository layout and git status first.',
    tool_calls: [
      {
        name: 'run_command',
        args: {
          CommandLine: '"git status"',
          WaitMsBeforeAsync: '5000',
          toolSummary: '"Check git status"',
        },
      },
      {
        name: 'read_file',
        args: {
          Path: '"/Users/dev/proj/hooks/registry.mjs"',
        },
      },
    ],
  },
  {
    step_index: 2,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T15:59:05Z',
    content: 'Created At: 2026-12-08T21:29:05+05:30\nCompleted At: 2026-12-08T21:29:06+05:30\nCommand exited with code 0.\n\nCommand output:\nOn branch master',
  },
  {
    step_index: 3,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T15:59:06Z',
    content: 'Showing lines 1-50 of 50\n1: export const HARNESS_REGISTRY = [];',
  },
  {
    step_index: 4,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T15:59:10Z',
    model: 'gemini-4-neon-high',
    input_tokens: 3029,
    cache_read_tokens: 7892,
    output_tokens: 287,
    thinking: 'Now let me update the file and run tests.',
    tool_calls: [
      {
        name: 'write_file',
        args: {
          Path: '"/Users/dev/proj/hooks/adapters/antigravity-cli.mjs"',
          Content: '"export function recordsToNormalized() {}"',
          Overwrite: 'true',
        },
      },
      {
        name: 'edit_file',
        args: {
          Path: '"/Users/dev/proj/hooks/registry.mjs"',
          Target: '"old"',
          Replacement: '"new"',
        },
      },
      {
        name: 'run_command',
        args: {
          CommandLine: '"node --test"',
          WaitMsBeforeAsync: '10000',
        },
      },
    ],
  },
  {
    step_index: 5,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T15:59:11Z',
    content: 'File written.',
  },
  {
    step_index: 6,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T15:59:12Z',
    content: 'File edited.',
  },
  {
    step_index: 7,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T15:59:14Z',
    content: 'Created At: 2026-12-08T21:29:14+05:30\nCompleted At: 2026-12-08T21:29:15+05:30\nCommand exited with code 1.\n\nCommand output:\n1 test failed',
  },
  {
    step_index: 8,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T15:59:20Z',
    model: 'gemini-4-neon-high',
    input_tokens: 4167,
    cache_read_tokens: 10922,
    output_tokens: 331,
    content: 'All done and verified.',
    tool_calls: [],
  },
];

test('recordsToNormalized — emits expected kinds with harness antigravity-cli', () => {
  const nrs = recordsToNormalized(GOLDEN_RECORDS);
  assert.ok(nrs.every(r => r.harness === 'antigravity-cli'));

  const kinds = nrs.map(r => r.kind);
  assert.ok(kinds.includes('user_turn'));
  assert.ok(kinds.includes('session_meta'));
  assert.ok(kinds.includes('assistant_turn'));
  assert.ok(kinds.includes('tokens'));
  assert.ok(kinds.includes('content_block'));
  assert.ok(kinds.includes('tool_use'));
  assert.ok(kinds.includes('tool_result'));
  assert.ok(kinds.includes('turn_complete'));
});

test('PLANNER_RESPONSE emits tokens, model, thinking, and text content_blocks', () => {
  const nrs = recordsToNormalized(GOLDEN_RECORDS);
  const tokens = nrs.filter(r => r.kind === 'tokens');
  assert.equal(tokens.length, 3);
  assert.deepEqual(tokens[0].tokens, { input: 9958, output: 161, cache_create: 0, cache_read: 0 });
  assert.deepEqual(tokens[1].tokens, { input: 3029, output: 287, cache_create: 0, cache_read: 7892 });
  assert.deepEqual(tokens[2].tokens, { input: 4167, output: 331, cache_create: 0, cache_read: 10922 });

  const assistants = nrs.filter(r => r.kind === 'assistant_turn');
  assert.equal(assistants.length, 3);
  assert.equal(assistants[0].model, 'gemini-4-neon-high');

  const thinkings = nrs.filter(r => r.kind === 'content_block' && r.block_type === 'thinking');
  assert.equal(thinkings.length, 2);
  assert.ok(thinkings[0].text.includes('repository layout'));

  const texts = nrs.filter(r => r.kind === 'content_block' && r.block_type === 'text');
  assert.equal(texts.length, 1);
  assert.equal(texts[0].text, 'All done and verified.');
});

test('tool_use normalizes Path, CommandLine, Target/Replacement, and bash category without setting sonic key', () => {
  const nrs = recordsToNormalized(GOLDEN_RECORDS).filter(r => r.kind === 'tool_use');
  assert.equal(nrs.length, 5);

  assert.equal(nrs[0].tool, 'run_command');
  assert.equal(nrs[0].category, 'git');
  assert.equal(nrs[0].input.command, 'git status');
  assert.equal(nrs[0].key, undefined);

  assert.equal(nrs[1].tool, 'read_file');
  assert.equal(nrs[1].category, null);
  assert.equal(nrs[1].input.file_path, '/Users/dev/proj/hooks/registry.mjs');

  assert.equal(nrs[2].tool, 'write_file');
  assert.equal(nrs[2].input.file_path, '/Users/dev/proj/hooks/adapters/antigravity-cli.mjs');

  assert.equal(nrs[3].tool, 'edit_file');
  assert.equal(nrs[3].input.file_path, '/Users/dev/proj/hooks/registry.mjs');
  assert.equal(nrs[3].input.old_string, 'old');
  assert.equal(nrs[3].input.new_string, 'new');

  assert.equal(nrs[4].tool, 'run_command');
  assert.equal(nrs[4].category, 'node');
});

test('GENERIC tool results correlate with preceding tool_calls and detect non-zero shell exit errors', () => {
  const results = recordsToNormalized(GOLDEN_RECORDS).filter(r => r.kind === 'tool_result');
  assert.equal(results.length, 5);

  assert.equal(results[0].tool, 'run_command');
  assert.equal(results[0].error, false);

  assert.equal(results[1].tool, 'read_file');
  assert.equal(results[1].error, false);

  assert.equal(results[2].tool, 'write_file');
  assert.equal(results[2].error, false);

  assert.equal(results[3].tool, 'edit_file');
  assert.equal(results[3].error, false);

  assert.equal(results[4].tool, 'run_command');
  assert.equal(results[4].error, true);
  assert.ok(results[4].error_text.includes('Command exited with code 1'));
});

test('orphan GENERIC record (e.g. live-tail mid-batch) falls back to tool unknown', () => {
  const nrs = recordsToNormalized([{
    step_index: 9,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-12-08T16:00:00Z',
    content: 'Command exited with code 0.',
  }]);
  assert.equal(nrs.length, 1);
  assert.equal(nrs[0].kind, 'tool_result');
  assert.equal(nrs[0].tool, 'unknown');
  assert.equal(nrs[0].error, false);
});

test('turn signals: ask_question emits input_required; final question emits input_required; final reply emits turn_complete', () => {
  const askRecords = [{
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T16:00:00Z',
    tool_calls: [{ name: 'ask_question', args: { questions: '[]' } }],
  }];
  const askNrs = recordsToNormalized(askRecords);
  const askSig = askNrs.find(r => r.kind === 'input_required');
  assert.ok(askSig, 'ask_question should emit input_required');
  assert.equal(askSig.reason, 'question_tool');

  const questionReply = [{
    step_index: 2,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T16:00:01Z',
    content: 'Would you like me to proceed with Option A?',
    tool_calls: [],
  }];
  const qNrs = recordsToNormalized(questionReply);
  const qSig = qNrs.find(r => r.kind === 'input_required');
  assert.ok(qSig, 'final question reply should emit input_required');
  assert.equal(qSig.reason, 'final_question');

  const doneReply = [{
    step_index: 3,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-12-08T16:00:02Z',
    content: 'All tests are passing.',
    tool_calls: [],
  }];
  const dNrs = recordsToNormalized(doneReply);
  const dSig = dNrs.find(r => r.kind === 'turn_complete');
  assert.ok(dSig, 'final non-question reply should emit turn_complete');
  assert.equal(dSig.reason, 'end_turn');
});

test('scaffolds, context_reset, ERROR_MESSAGE, invoke_subagent, and unknown_record', () => {
  const records = [
    { source: 'SYSTEM', type: 'EPHEMERAL_MESSAGE', created_at: 't1', content: 'Guardrail reminder' },
    { source: 'SYSTEM', type: 'SYSTEM_MESSAGE', created_at: 't2', content: 'System notice' },
    { source: 'SYSTEM', type: 'CONVERSATION_HISTORY', created_at: 't3' },
    { source: 'MODEL', type: 'ERROR_MESSAGE', status: 'ERROR', created_at: 't4', content: 'Boom' },
    {
      source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: 't5',
      tool_calls: [{ name: 'invoke_subagent', args: { TypeName: '"research"', Role: '"Codebase Researcher"', Prompt: '"Inspect files"' } }],
    },
    { source: 'MODEL', type: 'FUTURE_CLI_RECORD', status: 'DONE', created_at: 't6' },
  ];
  const nrs = recordsToNormalized(records);

  assert.equal(nrs.filter(r => r.kind === 'scaffold').length, 2);
  assert.equal(nrs.filter(r => r.kind === 'context_reset').length, 1);
  assert.equal(nrs.filter(r => r.kind === 'tool_result' && r.error).length, 1);
  const unk = nrs.find(r => r.kind === 'unknown_record');
  assert.ok(unk);
  assert.equal(unk.raw_type, 'FUTURE_CLI_RECORD');

  const session = reduceSession(nrs, {
    session_id: SESSION_ID,
    harness: 'antigravity-cli',
    capabilities: { size_proxy: 'tokens_work' },
  });
  assert.equal(session.context_resets, 1);
  assert.equal(session.subagent_count, 1);
});

test('reducer integration — file_ops, bash_categories, tokens, tool_errors, model', () => {
  const session = reduceSession(recordsToNormalized(GOLDEN_RECORDS), {
    session_id: SESSION_ID,
    project_id: 'Users-dev-proj',
    project_label: 'proj',
    harness: 'antigravity-cli',
    capabilities: { size_proxy: 'tokens_work' },
  });
  enrichSession(session);

  assert.equal(session.harness, 'antigravity-cli');
  assert.equal(session.user_turns, 1);
  assert.equal(session.assistant_turns, 3);
  assert.equal(session.tool_calls, 5);
  assert.equal(session.tool_errors, 1);
  assert.equal(session.tools.run_command.errors, 1);
  assert.equal(session.model, 'gemini-4-neon-high');
  assert.deepEqual(session.tokens, {
    input: 9958 + 3029 + 4167,
    output: 161 + 287 + 331,
    cache_create: 0,
    cache_read: 7892 + 10922,
    total: 9958 + 3029 + 4167 + 161 + 287 + 331 + 7892 + 10922,
  });
  assert.equal(session.file_ops['/Users/dev/proj/hooks/registry.mjs'].read, 1);
  assert.equal(session.file_ops['/Users/dev/proj/hooks/registry.mjs'].edit, 1);
  assert.equal(session.file_ops['/Users/dev/proj/hooks/adapters/antigravity-cli.mjs'].write, 1);
  assert.equal(session.bash_categories.git, 1);
  assert.equal(session.bash_categories.node, 1);
  assert.equal(session.content_blocks.thinking, 2);
  assert.equal(session.content_blocks.text, 1);
});
