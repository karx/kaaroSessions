/**
 * Canonical adapter traces — nr-compliance goldens AND the kind-map gatherer.
 * One fixture. Do not duplicate in HTML.
 */
export const GOLDEN_SESSIONS = {
  'claude-code': [
    { type: 'permission-mode', timestamp: 't1', permissionMode: 'acceptEdits' },
    { type: 'system', subtype: 'compact_boundary', timestamp: 't2' },
    { type: 'mode', timestamp: 't3', mode: 'plan' },
    { type: 'attachment', timestamp: 't4', attachment: { type: 'file' } },
    { type: 'ai-title', timestamp: 't5', aiTitle: 'Golden session' },
    { type: 'last-prompt', timestamp: 't5b', lastPrompt: 'do the thing' },
    { type: 'file-history-snapshot', timestamp: 't5c' },
    {
      type: 'system', subtype: 'turn_duration', timestamp: 't6',
      slug: 'golden-slug', durationMs: 1200, messageCount: 4,
      version: '2.0.0', entrypoint: 'cli', cwd: 'D:\\src\\x', gitBranch: 'main',
    },
    {
      type: 'user', timestamp: 't7', gitBranch: 'feat/y',
      message: { content: 'Please run /code-review on the auth module changes' },
    },
    {
      type: 'user', timestamp: 't7b',
      message: { content: [{ type: 'tool_result', is_error: true, tool_name: 'Bash' }] },
    },
    {
      type: 'assistant', timestamp: 't8',
      message: {
        model: 'claude-sonnet-4-6', stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 2, cache_read_input_tokens: 100 },
        content: [
          { type: 'text', text: 'Done.' },
          { type: 'thinking', thinking: 'hmm' },
          { type: 'tool_use', name: 'Bash', input: { command: 'git status' } },
          { type: 'tool_use', name: 'Read', input: { file_path: 'D:\\src\\x\\a.mjs' } },
        ],
      },
    },
    { type: 'totally-new-record-type', timestamp: 't9' },
  ],

  'codex': [
    {
      timestamp: '2026-08-21T19:00:00.000Z',
      type: 'session_meta',
      payload: {
        id: '01abc000-0000-7000-8000-000000000001',
        cwd: '/Users/vinayakarora/Documents/GitHub/kaaroSessions',
        cli_version: '0.148.0-alpha.9',
        originator: 'codex_work_desktop',
        model: 'gpt-5.5',
        git: { branch: 'main' },
      },
    },
    {
      timestamp: '2026-08-21T19:00:01.000Z',
      type: 'response_item',
      payload: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'Show me this Codex task clearly' }],
      },
    },
    {
      timestamp: '2026-08-21T19:00:02.000Z',
      type: 'response_item',
      payload: {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'I will inspect the project.' }],
      },
    },
    {
      timestamp: '2026-08-21T19:00:03.000Z',
      type: 'response_item',
      payload: {
        type: 'function_call',
        name: 'exec_command',
        call_id: 'call_1',
        arguments: '{"cmd":"git status","workdir":"/Users/vinayakarora/Documents/GitHub/kaaroSessions"}',
      },
    },
    {
      timestamp: '2026-08-21T19:00:04.000Z',
      type: 'response_item',
      payload: { type: 'function_call_output', call_id: 'call_1', output: 'Process exited with code 0' },
    },
    {
      timestamp: '2026-08-21T19:00:05.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          last_token_usage: {
            input_tokens: 100,
            output_tokens: 40,
            cached_input_tokens: 10,
            cache_write_input_tokens: 5,
          },
        },
      },
    },
  ],

  'pi': [
    { type: 'session', version: 3, id: 's1', timestamp: 't1', cwd: 'D:\\src\\ebrain' },
    { type: 'model_change', id: 'mc1', timestamp: 't2', provider: 'openai', modelId: 'gpt-5.4' },
    {
      type: 'message', id: 'u1', timestamp: 't3',
      message: { role: 'user', content: [{ type: 'text', text: 'hello pi' }] },
    },
    {
      type: 'message', id: 'a1', timestamp: 't4',
      message: {
        role: 'assistant',
        content: [
          { type: 'toolCall', id: 'tc1', name: 'read', arguments: { path: 'a.mjs' } },
          { type: 'toolCall', id: 'tc2', name: 'bash', arguments: { command: 'git status' } },
        ],
        provider: 'openai', model: 'gpt-5.4',
        usage: { input: 100, output: 40, cacheRead: 10, cacheWrite: 5 },
        stopReason: 'toolUse',
      },
    },
    { type: 'mystery', id: 'x1', timestamp: 't5' },
  ],

  'antigravity': [
    {
      step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE',
      created_at: '2026-06-07T00:15:33Z',
      content: '<USER_REQUEST>\nSet up the pool\n</USER_REQUEST>',
    },
    {
      step_index: 1, source: 'SYSTEM', type: 'EPHEMERAL_MESSAGE', status: 'DONE',
      created_at: '2026-06-07T00:15:34Z', content: 'Reminder: follow the workflow.',
    },
    {
      step_index: 2, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
      created_at: '2026-06-07T00:15:35Z', content: 'I will look at the files.',
      tool_calls: [
        { name: 'view_file', args: { AbsolutePath: '"D:/src/ebrain/README.md"' } },
        { name: 'run_command', args: { CommandLine: '"git status"', Cwd: '"D:\\\\src\\\\ebrain"' } },
      ],
    },
    { step_index: 4, source: 'MODEL', type: 'VIEW_FILE', status: 'ERROR', created_at: '2026-06-07T00:15:41Z', content: 'Permission denied.' },
    { step_index: 5, source: 'MODEL', type: 'BRAND_NEW_STEP', status: 'DONE', created_at: '2026-06-07T00:15:42Z' },
  ],

  'antigravity-cli': [
    {
      step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE',
      created_at: '2026-12-08T15:59:02Z',
      content: '<USER_REQUEST>\nCheck the harness pipeline and run tests\n</USER_REQUEST>',
    },
    {
      step_index: 1, source: 'SYSTEM', type: 'EPHEMERAL_MESSAGE', status: 'DONE',
      created_at: '2026-12-08T15:59:03Z', content: 'Reminder: follow TDD.',
    },
    {
      step_index: 2, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
      created_at: '2026-12-08T15:59:04Z',
      model: 'gemini-4-neon-high',
      input_tokens: 9958, cache_read_tokens: 0, output_tokens: 161,
      thinking: 'Let me read the registry and check git status.',
      content: 'Checking the registry and repository status.',
      tool_calls: [
        { name: 'read_file', args: { Path: '"/Users/dev/proj/hooks/registry.mjs"' } },
        { name: 'run_command', args: { CommandLine: '"git status"', WaitMsBeforeAsync: '5000' } },
      ],
    },
    {
      step_index: 3, source: 'MODEL', type: 'GENERIC', status: 'DONE',
      created_at: '2026-12-08T15:59:05Z', content: 'Showing lines 1-20 of 20',
    },
    {
      step_index: 4, source: 'MODEL', type: 'GENERIC', status: 'DONE',
      created_at: '2026-12-08T15:59:06Z', content: 'Command exited with code 1.\n\nCommand output:\nfatal: error',
    },
    {
      step_index: 5, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
      created_at: '2026-12-08T15:59:10Z',
      model: 'gemini-4-neon-high',
      input_tokens: 3029, cache_read_tokens: 7892, output_tokens: 120,
      content: 'All checks complete.',
      tool_calls: [],
    },
    { step_index: 6, source: 'MODEL', type: 'BRAND_NEW_CLI_STEP', status: 'DONE', created_at: '2026-12-08T15:59:11Z' },
  ],

  'grok': [
    {
      timestamp: 1780830790, method: 'session/update',
      params: { sessionId: 's1', update: {
        sessionUpdate: 'user_message_chunk',
        content: { type: 'text', text: 'Create a branch and build!' },
        _meta: { modelId: 'grok-composer-2.5-fast' },
      } },
    },
    {
      timestamp: 1780830791, method: 'session/update',
      params: { sessionId: 's1', update: {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'On it — creating the branch now.' },
      } },
    },
    {
      timestamp: 1780830792, method: 'session/update',
      params: { sessionId: 's1', update: {
        sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'Shell',
        rawInput: { command: 'node --test', description: 'Run tests' },
      } },
    },
    {
      timestamp: 1780830793, method: 'session/update',
      params: { sessionId: 's1', update: { sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed' } },
    },
    {
      timestamp: 1780831787, method: '_x.ai/session/update',
      params: { sessionId: 's1', update: { sessionUpdate: 'compaction_checkpoint', checkpoint_id: 'abc' } },
    },
    { timestamp: 1780831788, method: 'session/new_thing', params: {} },
  ],

  'opencode': [
    {
      id: 'ses_1', version: '1.0.201', projectID: 'p1',
      directory: 'D:\\src\\x', title: 'Golden opencode',
      time: { created: 1766698155332, updated: 1766698155332 },
    },
    {
      id: 'msg_u1', sessionID: 'ses_1', role: 'user',
      time: { created: 1766698062733 },
      _parts: [{ id: 'prt_1', type: 'text', text: 'create a README' }],
    },
    {
      id: 'msg_a1', sessionID: 'ses_1', role: 'assistant',
      time: { created: 1766698107679, completed: 1766698137064 },
      modelID: 'glm-4.7-free', providerID: 'opencode', mode: 'build',
      tokens: { input: 25801, output: 166, reasoning: 0, cache: { read: 70, write: 12 } },
      finish: 'stop',
      _parts: [
        {
          id: 'prt_t1', type: 'tool', callID: 'call_1', tool: 'glob',
          state: { status: 'completed', input: { pattern: '**/*.md' }, time: { start: 1, end: 2 } },
        },
        { id: 'prt_x1', type: 'step-start' },
      ],
    },
  ],

  'copilot': [
    {
      kind: 0,
      v: {
        version: 3, sessionId: 'abc', creationDate: 1779124637563,
        customTitle: 'Golden copilot', inputState: {},
        requests: [{
          requestId: 'r1', timestamp: 1780942410161, modelId: 'copilot/oswe-vscode-prime',
          message: { text: 'What is the ontology?', parts: [] },
          response: [
            {
              kind: 'toolInvocationSerialized',
              invocationMessage: { value: 'Reading [](file:///d%3A/src/x/README.md)' },
              isComplete: true, toolCallId: 'c1', toolId: 'copilot_readFile',
            },
            { kind: 'markdownContent', content: { value: 'The ontology is…' } },
          ],
          completionTokens: 1092,
        }],
      },
    },
    { kind: 2, k: ['requests'], v: [{
      requestId: 'r2', timestamp: 1780942410200, modelId: 'copilot/oswe-vscode-prime',
      message: { text: 'thanks', parts: [] }, response: [],
    }] },
    { kind: 2, k: ['requests', 0, 'response'], v: [
      { kind: 'markdownContent', content: { value: 'Sure thing.' } },
    ] },
    { kind: 1, k: ['requests', 0, 'completionTokens'], v: 42 },
    { kind: 7, k: 'something', v: {} },
  ],

  'command-code': [
    {
      id: 'u1', timestamp: 't1', sessionId: 's1', parentId: null,
      role: 'user', gitBranch: 'main',
      content: [{ type: 'text', text: 'Please refactor the auth module' }],
      metadata: { timestamp: 't1', source: 'cli', messageId: 'm1', version: 2 },
    },
    {
      id: 'a1', timestamp: 't2', sessionId: 's1', parentId: 'u1',
      role: 'assistant', gitBranch: 'feat/auth',
      content: [
        { type: 'reasoning', text: 'The user wants auth refactored. Let me look at the files.' },
        { type: 'tool-call', toolCallId: 'call_1', toolName: 'read_file', input: { absolutePath: '/src/auth.mjs' } },
        { type: 'tool-call', toolCallId: 'call_2', toolName: 'shell_command', input: { command: 'git status' } },
      ],
      metadata: { timestamp: 't2', source: 'cli', version: 2 },
    },
    {
      id: 't1', timestamp: 't3', sessionId: 's1', parentId: 'a1',
      role: 'tool', gitBranch: 'feat/auth',
      content: [
        { type: 'tool-result', toolCallId: 'call_1', toolName: 'read_file', output: { type: 'text', value: '// auth code...' } },
        { type: 'tool-result', toolCallId: 'call_2', toolName: 'shell_command', output: { type: 'text', value: 'On branch feat/auth' } },
      ],
      metadata: { timestamp: 't3', source: 'cli', version: 2 },
    },
    {
      id: 'u2', timestamp: 't4', sessionId: 's1', parentId: 't1',
      role: 'user', gitBranch: 'feat/auth',
      content: [
        { type: 'text', text: 'Also add /test coverage' },
        { type: 'tool-result', toolCallId: 'call_3', toolName: 'edit_file', output: { type: 'error-text', value: 'Permission denied' } },
      ],
      metadata: { timestamp: 't4', source: 'cli', messageId: 'm2', version: 2 },
    },
    {
      id: 'a2', timestamp: 't5', sessionId: 's1', parentId: 'u2',
      role: 'assistant', gitBranch: 'feat/auth',
      content: [
        { type: 'text', text: 'I see the permission error. Let me fix that and add the test.' },
      ],
      metadata: { timestamp: 't5', source: 'cli', version: 2 },
    },
    {
      id: 'u3', timestamp: 't6', sessionId: 's1', parentId: 'a2',
      role: 'user', gitBranch: 'main',
      content: [{ type: 'text', text: 'looks good' }],
      metadata: { timestamp: 't6', source: 'cli', messageId: 'm3', version: 2 },
    },
  ],
};
