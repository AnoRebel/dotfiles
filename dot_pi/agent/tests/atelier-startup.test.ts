import { test, expect } from 'bun:test';
import { agentDir, sdk, tui } from './preload.ts';

test('real Atelier startup mounts its footer, framed editor and full live sidebar', async () => {
  const bus = sdk.createEventBus();
  const leases: boolean[] = [];
  bus.on('local-permissions:ui-lease', (value: any) => leases.push(value.active));
  const terminalInputs = new Set<(data: string) => any>();
  const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/atelier/index.ts`], '/tmp', '/tmp/pi-atelier-startup-loader', bus);
  expect(loaded.errors).toEqual([]);
  const extension = loaded.extensions[0]!;
  loaded.runtime.getThinkingLevel = () => 'medium';
  loaded.runtime.getActiveTools = () => ['read'];
  loaded.runtime.getAllTools = () => [{ name: 'read', description: 'Read files' }];
  loaded.runtime.getCommands = () => ['atelier', 'todos', 'stash', 'permissions'].map(name => ({ name }));
  const terminal: any = { rows: 120, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = { terminal, requestRender() {}, render: () => [],
    showOverlay() {}, hideOverlay() {}, getOverlayStack: () => [] };
  const theme: any = { fg: (_: string, text: string) => text, bold: (text: string) => text,
    borderColor: (text: string) => text, selectList: {} };
  const keys: any = { matches: () => false, getKeys: () => [] };
  let footerFactory: any, editorFactory: any, sidebar: any;
  const widgets = new Map<string, any>();
  const loaderVisibility: boolean[] = [];
  const statuses = new Map([['permissions', 'destructive']]);
  const errors: string[] = [];
  const ctx: any = {
    mode: 'tui', hasUI: true, cwd: '/tmp', isProjectTrusted: () => false, isIdle: () => true,
    getContextUsage: () => ({ tokens: 1000, contextWindow: 1000000, percent: 0.1 }),
    model: { id: 'gpt-5.5', provider: 'openai', contextWindow: 1000000 },
    modelRegistry: { isUsingOAuth: () => true }, sessionManager: sdk.SessionManager.inMemory('/tmp'),
    ui: { setFooter: (next: any) => { footerFactory = next; },
      setWidget: (key: string, factory: any) => { if (factory) widgets.set(key, factory(host, theme)); else widgets.delete(key); },
      setWorkingVisible: (visible: boolean) => loaderVisibility.push(visible),
      setEditorComponent: (next: any) => { editorFactory = next; },
      notify: (message: string, level: string) => { if (level === 'error') errors.push(message); },
      onTerminalInput: (fn: (data: string) => any) => { terminalInputs.add(fn); return () => { terminalInputs.delete(fn); }; },
      custom: (factory: any, options: any) => new Promise(resolve => {
        const component = factory(host, theme, keys, resolve);
        if (typeof options?.overlayOptions === 'function') sidebar = component;
        else resolve(undefined); // Non-sidebar dialogs are cancelled by this fixture.
        options?.onHandle?.({ hide: () => resolve(undefined), setHidden() {}, isHidden: () => false,
          setOptions() {}, setFocused() {} });
      }),
    },
  };
  ctx.sessionManager.appendMessage({ role: 'assistant', api: 'openai-responses', provider: 'openai',
    model: 'gpt-5.5', timestamp: Date.now(), content: [{ type: 'text', text: 'Test response' }], stopReason: 'stop',
    usage: { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0, totalTokens: 1100,
      cost: { input: 0.01, output: 0.01, cacheRead: 0, cacheWrite: 0, total: 0.02 } } });
  ctx.sessionManager.appendMessage({ role: 'toolResult', toolName: 'todo', toolCallId: 'test-todo', timestamp: Date.now(),
    content: [{ type: 'text', text: 'One task' }], details: { tasks: [{ id: 1, subject: 'Review Atelier', status: 'in_progress' }] } });
  const emit = async (name: string, event: any = {}) => {
    for (const handler of extension.handlers.get(name) ?? []) await handler(event, ctx);
  };
  let footer: any;
  try {
    await emit('session_start');
    expect(errors).toEqual([]);
    expect(typeof footerFactory).toBe('function');
    expect(typeof editorFactory).toBe('function');
    expect(sidebar).toBeDefined();
    footer = footerFactory(host, theme, { getGitBranch: () => 'main', getExtensionStatuses: () => statuses, onBranchChange: () => () => {} });
    const editor = editorFactory(host, theme, keys);
    expect(editor.render(100).join('\n')).toContain('╭');
    const activity = widgets.get('atelier-activity');
    expect(activity).toBeDefined();
    const activityText = (width = 100) => tui.stripTerminalSequences(activity.render(width).join('\n'));
    expect(loaderVisibility.at(-1)).toBe(false);
    expect(activityText()).toContain('Ready');
    expect(activityText()).toContain('Ask risky');
    expect(activityText()).not.toContain('Destructive');
    expect(activityText()).not.toContain('Allow all');
    expect(activityText(20)).toContain('Ask risky');
    expect(activityText()).toContain('/todos');
    expect(activityText().trimEnd()).toEndWith('/atelier panels');
    expect(editor.render(100).join('\n')).not.toContain('READY');
    editor.setText('unsubmitted draft');
    statuses.set('permissions', 'session-all'); expect(activityText()).toContain('Allow all (session)');
    expect(activityText(30)).toContain('Allow all (session)');
    expect(activityText(30)).not.toContain('/todos');
    statuses.set('permissions', 'strict'); expect(activityText()).toContain('Strict');
    statuses.delete('permissions'); expect(activityText()).toContain('Unknown');
    statuses.set('permissions', 'strict');
    for (const width of [1, 4, 8, 16, 30, 60, 120]) for (const row of activity.render(width)) expect(tui.visibleWidth(row)).toBeLessThanOrEqual(width);
    const message = ctx.sessionManager.getBranch().find((entry: any) => entry.type === 'message' && entry.message.role === 'assistant').message;
    const stream = (type: string) => emit('message_update', { message, assistantMessageEvent: { type, contentIndex: 0, delta: 'x', partial: message } });
    await emit('agent_start'); expect(activityText()).toContain('Working');
    await emit('before_provider_request'); expect(activityText()).toContain('Working');
    await stream('thinking_delta'); expect(activityText()).toContain('Thinking');
    await stream('text_delta'); expect(activityText()).toContain('Replying');
    expect(editor.render(100).join('\n')).not.toContain('WORKING');
    await emit('tool_execution_start', { toolCallId: 'one', toolName: 'read', args: { path: '/tmp/a' } });
    await emit('tool_execution_start', { toolCallId: 'two', toolName: 'read', args: { path: '/tmp/b' } });
    await stream('thinking_delta'); expect(activityText()).toContain('Running tools');
    await emit('tool_execution_end', { toolCallId: 'one', toolName: 'read', result: {}, isError: false });
    expect(activityText()).toContain('Running tools');
    await emit('tool_execution_end', { toolCallId: 'two', toolName: 'read', result: {}, isError: true });
    expect(activityText()).toContain('Working');
    await stream('thinking_delta');
    await emit('message_end', { message: { ...message, stopReason: 'aborted' } });
    expect(activityText()).not.toContain('Thinking');
    await emit('agent_settled'); expect(activityText()).toContain('Ready');
    expect(editor.getText()).toBe('unsubmitted draft');
    await emit('agent_start'); await stream('thinking_delta');
    await extension.commands.get('atelier')!.handler('disable', ctx);
    expect(widgets.has('atelier-activity')).toBe(false); expect(loaderVisibility.at(-1)).toBe(true);
    await extension.commands.get('atelier')!.handler('enable', ctx);
    footer = footerFactory(host, theme, { getGitBranch: () => 'main', getExtensionStatuses: () => statuses, onBranchChange: () => () => {} });
    const replacement = widgets.get('atelier-activity'); expect(replacement).toBeDefined();
    expect(replacement.render(100).join('\n')).not.toContain('Thinking');
    expect(loaderVisibility.at(-1)).toBe(false);
    const plain = tui.stripTerminalSequences(sidebar.render(44).join('\n'));
    for (const label of ['AGENT', 'ACTIVITY', 'CONTEXT', 'WORKSPACE', 'USAGE', 'TOOLS', 'Review Atelier']) expect(plain).toContain(label);
    for (const height of [8, 12, 24, 40, 120]) {
      terminal.rows = height;
      for (const width of [28, 36, 44, 60, 72]) {
        const rows = sidebar.render(width);
        expect(rows.length).toBeLessThanOrEqual(height);
        for (const row of rows) expect(tui.visibleWidth(row)).toBeLessThanOrEqual(width);
      }
    }
    const initialListeners = terminalInputs.size;
    await extension.commands.get('atelier')!.handler('panels', ctx);
    expect(terminalInputs.size).toBe(initialListeners + 1);
    expect(leases.at(-1)).toBe(true);
    expect(tui.stripTerminalSequences(sidebar.render(44).join('\n'))).toContain('Esc back');
    const consumed = [...terminalInputs].map(fn => fn('\x1b'));
    expect(consumed.some(value => value?.consume)).toBe(true);
    expect(terminalInputs.size).toBe(initialListeners);
    expect(leases.at(-1)).toBe(false);
    await extension.commands.get('atelier')!.handler('panels', ctx);
    await extension.commands.get('atelier')!.handler('sidebar off', ctx);
    expect(terminalInputs.size).toBe(initialListeners);
    expect(leases.at(-1)).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await emit('session_shutdown'); footer?.dispose();
  }
  expect(widgets.has('atelier-activity')).toBe(false);
  expect(loaderVisibility.at(-1)).toBe(true);
});
