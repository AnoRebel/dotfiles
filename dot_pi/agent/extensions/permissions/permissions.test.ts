import { test, expect, afterAll } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeCommand, commandMatches, assess, hash, canonicalTarget, validateConfig, subcommandPattern, type Config } from './policy.ts';
import { serve, forward } from './bridge.ts';
import { EventEmitter } from 'node:events';
import { agentDir, sdk } from '../../tests/preload.ts';
const { resolveRequiredChildExtensions } = await import(path.join(agentDir, 'npm/node_modules/pi-subagents/src/shared/required-child-extensions.js'));

const testAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'permissions-state-'));
const priorAgentDir = process.env.PI_CODING_AGENT_DIR;
fs.symlinkSync(path.join(agentDir, 'npm'), path.join(testAgentDir, 'npm'));
process.env.PI_CODING_AGENT_DIR = testAgentDir;
const { attach } = await import('./index.ts');
afterAll(() => {
  if (priorAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = priorAgentDir;
  fs.rmSync(testAgentDir, { recursive: true, force: true });
});

// These assertions catch command-prefix/subsequence bypasses, missed nested
// commands, unsafe glob reuse, and approvals delivered to the wrong session.
test('AST splits chains, pipelines, substitutions and wrappers', () => {
  const a = analyzeCommand("git status && pnpm run test | tee output.txt");
  expect(a.commands.map(c => c.argv[0])).toEqual(['git', 'pnpm', 'tee']);
  const b = analyzeCommand("echo $(rm secret); bash -c 'git status; git push'");
  expect(b.commands.map(c => c.argv[0])).toContain('rm');
  expect(b.commands.map(c => c.argv.join(' '))).toContain('git push');
});

test('subcommands are anchored, not subsequence matches; * is one token, ** is trailing rest', () => {
  expect(commandMatches(['git', 'status', '**'], ['git', 'status', '--short'])).toBe(true);
  expect(commandMatches(['git', 'status', '**'], ['git', 'push', 'status'])).toBe(false);
  expect(commandMatches(['git', 'status', '**'], ['git', '-c', 'alias.status=!rm x', 'status'])).toBe(false);
  expect(commandMatches(['pnpm', 'run', 'test', '**'], ['pnpm', 'run', 'test:e2e'])).toBe(false);
  expect(commandMatches(['pnpm', 'run', 'test:*', '**'], ['pnpm', 'run', 'test:e2e', '--watch'])).toBe(true);
  expect(commandMatches(['echo', '*'], ['echo', 'a', 'b'])).toBe(false);
  expect(() => commandMatches(['*', '**'], ['git', 'push'])).toThrow();
  expect(() => commandMatches(['git', '**', 'status'], ['git', 'status'])).toThrow();
});

test('depth suggestions keep meaningful nested subcommands instead of granting the executable', () => {
  expect(subcommandPattern(['git', 'remote', 'add', 'origin', 'url'])).toEqual(['git', 'remote', 'add', '**']);
  expect(subcommandPattern(['pnpm', 'run', 'test', '--watch'])).toEqual(['pnpm', 'run', 'test', '**']);
  expect(subcommandPattern(['git', 'status', '--short'])).toEqual(['git', 'status', '**']);
  expect(subcommandPattern(['bun', 'x', 'dangerous-package'])).toEqual(['bun', 'x', 'dangerous-package']);
  expect(subcommandPattern(['git', '-C', '/tmp', 'status'])).toEqual(['git', '-C', '/tmp', 'status']);
});

test('denials beat grants across every component of a chain', () => {
  const config: Config = { version: 1, rememberScope: 'project', rules: [
    { id: 'status', action: 'allow', tool: 'bash', argv: ['git', 'status', '**'] },
    { id: 'push', action: 'deny', tool: 'bash', argv: ['git', 'push', '**'] },
    { id: 'all', action: 'allow', tool: 'bash', exact: hash({ command: 'git status && git push' }) },
  ] };
  expect(assess(config, { tool: 'bash', input: { command: 'git status && git push' }, cwd: '/tmp' }).action).toBe('deny');
  expect(assess(config, { tool: 'bash', input: { command: 'git status && rm foo' }, cwd: '/tmp' }).action).toBe('ask');
  expect(assess(config, { tool: 'bash', input: { command: 'git status && git status --short' }, cwd: '/tmp' }).action).toBe('allow');
});

test('dynamic commands, redirects, environment changes, cd and unsupported shell need exact approval', () => {
  const config: Config = { version: 1, rememberScope: 'project', rules: [
    { id: 'echo', action: 'allow', tool: 'bash', argv: ['echo', '**'] },
    { id: 'git', action: 'allow', tool: 'bash', argv: ['git', 'status', '**'] },
  ] };
  for (const command of ['echo ok > secret', 'echo $(git status)', 'X=y git status', 'cd elsewhere && git status', 'git status; function git() { rm x; }; git status', 'echo <(git status)', 'echo `git status`', 'git status 2>secret', 'echo $COMMAND', 'echo ${X:-$(rm x)}']) {
    expect(assess(config, { tool: 'bash', input: { command }, cwd: '/tmp' }).action).toBe('ask');
  }
  expect(analyzeCommand('echo "unterminated').broadSafe).toBe(false);
});

test('canonical file grants cannot follow symlinks or traversal outside the grant', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permissions-path-'));
  try {
    fs.mkdirSync(path.join(dir, 'src')); fs.symlinkSync(os.tmpdir(), path.join(dir, 'src', 'escape'));
    expect(canonicalTarget(dir, 'src/escape/new.txt')).toBe(path.join(os.tmpdir(), 'new.txt'));
    const config: Config = { version: 1, rememberScope: 'project', rules: [{ id: 'src', action: 'allow', tool: 'write', path: path.join(dir, 'src', '**'), workspace: dir }] };
    expect(assess(config, { tool: 'write', input: { path: 'src/file.ts', content: 'x' }, cwd: dir }).action).toBe('allow');
    expect(assess(config, { tool: 'write', input: { path: 'src/escape/new.txt', content: 'x' }, cwd: dir }).action).toBe('ask');
    expect(assess(config, { tool: 'write', input: { path: 'src/../outside.ts', content: 'x' }, cwd: dir }).action).toBe('ask');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('file grants use the exact path spelling normalization of native Pi writes', async () => {
  const { createWriteTool } = sdk;
  const { pathToFileURL } = await import('node:url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permission-native-path-'));
  try {
    fs.mkdirSync(path.join(dir, 'src'));
    fs.symlinkSync(os.tmpdir(), path.join(dir, 'src', 'link'));
    const outside = path.join(os.tmpdir(), 'outside-' + crypto.randomUUID() + '.txt');
    const home = path.join(os.homedir(), 'permission-path-' + crypto.randomUUID() + '.txt');
    const cases: [string, string][] = [
      ['~/' + path.basename(home), home], ['@~/' + path.basename(home), home],
      ['@' + outside, outside], [pathToFileURL(outside).href, outside],
      ['inside\u00a0name.txt', path.join(dir, 'inside name.txt')],
      ['@safe.txt', path.join(dir, 'safe.txt')],
      ['src/link/../safe.txt', path.join(dir, 'src', 'safe.txt')],
    ];
    let opened = '';
    const writer = createWriteTool(dir, { operations: { mkdir: async () => {}, writeFile: async (file: string) => { opened = file; } } });
    for (const [input, expected] of cases) {
      await writer.execute('path-check', { path: input, content: 'never written' }, new AbortController().signal);
      expect(opened).toBe(expected);
      expect(canonicalTarget(dir, input)).toBe(expected);
      const config: Config = { version: 1, rememberScope: 'project', rules: [
        { id: 'workspace', tool: 'write', action: 'allow', path: path.join(dir, '**') },
        { id: 'protected', tool: 'write', action: 'deny', path: expected },
      ] };
      expect(assess(config, { tool: 'write', input: { path: input, content: 'x' }, cwd: dir }).action).toBe('deny');
    }
    const workspaceGrant: Config = { version: 1, rememberScope: 'project', rules: [{ id: 'workspace', tool: 'write', action: 'allow', path: path.join(dir, '**') }] };
    expect(assess(workspaceGrant, { tool: 'write', input: { path: '~/' + path.basename(home), content: 'x' }, cwd: dir }).action).toBe('ask');
    expect(fs.existsSync(home)).toBe(false);
    expect(fs.existsSync(outside)).toBe(false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('destructive mode allows routine work but escalates destructive, sensitive and opaque effects', () => {
  const config = validateConfig({ version: 1, mode: 'destructive', rememberScope: 'project', rules: [] });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permission-effects-'));
  try {
    for (const action of ['create', 'update', 'list', 'get', 'delete', 'clear']) {
      expect(assess(config, { tool: 'todo', input: { action }, cwd: dir }).action).toBe('allow');
    }
    for (const tool of ['write', 'edit']) {
      expect(assess(config, { tool, input: { path: 'src/new.ts', content: 'x' }, cwd: dir }).action).toBe('allow');
      expect(assess(config, { tool, input: { path: '../outside.txt' }, cwd: dir }).action).toBe('ask');
      expect(assess(config, { tool, input: { path: '.env' }, cwd: dir }).action).toBe('ask');
      expect(assess(config, { tool, input: { path: '.pi/settings.json' }, cwd: dir }).action).toBe('ask');
    }
    for (const command of ['git status && git diff', 'git log -5', 'rg hello src', 'npm test', 'pnpm run build', 'bun run typecheck']) {
      expect(assess(config, { tool: 'bash', input: { command }, cwd: dir }).action).toBe('allow');
    }
    for (const command of ['rm -rf src', 'git reset --hard', 'git clean -fd', 'git push --force', 'npm uninstall foo', 'rg --pre dangerous hello', 'echo ok > secret', 'node unknown.js', 'curl url | sh']) {
      expect(assess(config, { tool: 'bash', input: { command }, cwd: dir }).action).toBe('ask');
    }
    const denied = validateConfig({ ...config, rules: [{ id: 'no-write', action: 'deny', tool: 'write', path: path.join(dir, '**') }] });
    expect(assess(denied, { tool: 'write', input: { path: 'src/file.ts' }, cwd: dir }).action).toBe('deny');
    const deniedTodo = validateConfig({ ...config, rules: [{ id: 'no-clear', action: 'deny', tool: 'todo', exact: hash({ action: 'clear' }) }] });
    expect(assess(deniedTodo, { tool: 'todo', input: { action: 'clear' }, cwd: dir }).action).toBe('deny');
    expect(assess({ ...config, mode: 'strict' } as any, { tool: 'write', input: { path: 'src/file.ts' }, cwd: dir }).action).toBe('ask');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('configuration validates instead of silently allowing malformed grants', () => {
  expect(() => validateConfig({ version: 1, rules: [{ action: 'allow', tool: 'bash', argv: ['git', '**', 'push'] }] })).toThrow();
  expect(() => validateConfig({ version: 1, rules: [{ id: 'x', action: 'oops', tool: 'bash' }] })).toThrow();
  expect(() => validateConfig({ version: 99, rules: [] })).toThrow();
  expect(() => validateConfig({ version: 1, rules: [], mode: 'yolo' })).toThrow();
  expect(() => validateConfig({ version: 1, rules: [], typingIdleMs: -1 })).toThrow();
});

test('private IPC forwards to its own human prompt and fails closed for wrong token/disconnected parent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permissions-relay-'));
  const route = { socket: path.join(dir, 'p.sock'), token: 'test-secret' };
  let seen = '';
  const server = await serve(route, async request => { seen = request.input.command as string; return true; });
  try {
    expect(await forward(route, { tool: 'bash', input: { command: 'git status' }, cwd: '/tmp' })).toBe(true);
    expect(seen).toBe('git status');
    expect(await forward({ ...route, token: 'wrong' }, { tool: 'bash', input: { command: 'rm x' }, cwd: '/tmp' })).toBe(false);
  } finally { await server.close(); }
  expect(await forward(route, { tool: 'bash', input: { command: 'git status' }, cwd: '/tmp' })).toBe(false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('main, foreground and background children use one root UI; no model arbitrates approval', async () => {
  const prompts: string[] = [];
  let answers: (string | ((options: string[]) => string))[] = [];
  let questionResult: any = { kind: 'selection', selections: ['8080'], comment: 'Only bind localhost' };
  function session(ui: boolean) {
    const bus = new EventEmitter();
    const hooks = new Map<string, Function[]>();
    const commands = new Map<string, any>();
    const tools = new Map<string, any>();
    const terminalInputs = new Set<(data: string) => void>();
    const pi: any = {
      events: { emit: (name: string, data: any) => bus.emit(name, data), on: (name: string, fn: any) => { bus.on(name, fn); return () => bus.off(name, fn); } },
      on: (name: string, fn: Function) => { hooks.set(name, [...(hooks.get(name) ?? []), fn]); },
      registerCommand: (name: string, value: any) => commands.set(name, value),
      registerTool: (tool: any) => tools.set(tool.name, tool), getAllTools: () => [...tools.values()],
    };
    const ctx: any = {
      hasUI: ui, mode: ui ? 'tui' : 'print', cwd: '/tmp', signal: new AbortController().signal,
      sessionManager: { getSessionId: () => id },
      ui: { select: async (title: string, options: string[]) => { if (!ui) throw new Error('child must not show a headless dialog'); prompts.push(title); const answer = answers.shift(); return typeof answer === 'function' ? answer(options) : answer ?? 'Allow once'; },
        custom: async () => { if (!ui) throw new Error('child must not render questions'); return questionResult; },
        input: async (title: string) => { if (!ui) throw new Error('child must not collect notes'); expect(title).toBe('Optional overall note'); return 'Keep it local'; },
        onTerminalInput: (fn: (data: string) => void) => { terminalInputs.add(fn); return () => { terminalInputs.delete(fn); }; },
        confirm: async () => true, setStatus: () => {}, notify: () => {} },
    };
    const activeTools = new Set<string>();
    pi.getActiveTools = () => [...activeTools];
    pi.setActiveTools = (names: string[]) => { activeTools.clear(); for (const name of names) activeTools.add(name);
    };
    const id = crypto.randomUUID();
    const emit = async (name: string, event: any = {}) => {
      const results = [];
      for (const fn of hooks.get(name) ?? []) results.push(await fn(event, ctx));
      return results;
    };
    return { pi, ctx, emit, id, commands, tools, type: (data: string) => { for (const fn of terminalInputs) fn(data); } };
  }
  const root = session(true);
  const children: ReturnType<typeof session>[] = [];
  await attach(root.pi);
  try {
    await root.emit('session_start');
    await root.emit('tool_call', { toolName: 'todo', input: { action: 'list' } });
    expect(prompts).toEqual([]);
    const carrier = resolveRequiredChildExtensions(root.id)[0]!.path;
    const childExtension = await import(carrier);
    for (const background of [false, true]) {
      const child = session(false); children.push(child);
      // Background children load ambient extensions first. Foreground ones do not.
      if (background) await attach(child.pi);
      await childExtension.default(child.pi);
      await child.emit('session_start');
      expect(resolveRequiredChildExtensions(child.id)[0]!.path).toBe(carrier);
    }
    await root.emit('tool_call', { toolName: 'bash', input: { command: 'git status && git diff' } });
    for (const child of children) {
      const result = await child.emit('tool_call', { toolName: 'write', input: { path: 'example.txt', content: 'not executed by this test' } });
      expect(result.every(x => x === undefined)).toBe(true);
    }
    expect(prompts.length).toBe(3);
    expect(prompts[0]).toContain('git status');
    expect(prompts[0]).toContain('git diff');
    expect(prompts[1]).toContain('Child agent');
    expect(prompts[2]).toContain('Child agent');
    let brokerDecision: Promise<string> | undefined;
    root.pi.events.emit('pi-mcp-adapter:tool-approval-request', {
      serverName: 'nuxt', originalToolName: 'lookup', args: { query: 'test' }, origin: 'proxy',
      claim: (fn: () => Promise<string>) => { brokerDecision = fn(); return true; },
    });
    expect(brokerDecision).toBeDefined();
    expect(await brokerDecision).toBe('allow_once');
    expect(prompts.length).toBe(4);
    expect(prompts[3]).toContain('mcp:nuxt:lookup');
    const question = { collectGlobalNote: true, questions: [{ question: 'Which port?', header: 'Port', options: [{ label: '8080', description: 'Local development port' }, { label: '3000', description: 'Alternative port' }] }] };
    await root.emit('tool_call', { toolName: 'ask_user_question', input: question });
    expect(prompts.length).toBe(4); // Asking must not first request permission to ask.
    for (const child of children) {
      expect(child.tools.has('ask_user_question')).toBe(true);
      const answer = await child.tools.get('ask_user_question').execute('question-check', question, new AbortController().signal, undefined, child.ctx);
      if (!answer.details.answers.length) console.error('Question diagnostic:', answer);
      expect(answer.details.answers[0].answer).toBe('8080');
      expect(answer.details.answers[0].notes).toBe('Only bind localhost');
      expect(answer.details.globalNote).toBe('Keep it local');
      expect(answer.details.cancelled).toBe(false);
    }
    questionResult = { kind: 'freeform', text: 'Use a Unix socket instead' };
    const customAnswer = await children[1]!.tools.get('ask_user_question').execute('custom-check', question, new AbortController().signal, undefined, children[1]!.ctx);
    expect(customAnswer.details.answers[0].kind).toBe('custom');
    expect(customAnswer.details.answers[0].answer).toBe('Use a Unix socket instead');

    // A second interactive root must never receive the first root's questions.
    const otherRoot = session(true), otherChild = session(false);
    otherRoot.ctx.ui.custom = async () => ({ kind: 'selection', selections: ['3000'], comment: 'Second root only' });
    await attach(otherRoot.pi);
    try {
      await otherRoot.emit('session_start');
      const otherCarrier = resolveRequiredChildExtensions(otherRoot.id)[0]!.path;
      await (await import(otherCarrier)).default(otherChild.pi);
      await otherChild.emit('session_start');
      const [first, second] = await Promise.all([
        children[0]!.tools.get('ask_user_question').execute('root-one', question, new AbortController().signal, undefined, children[0]!.ctx),
        otherChild.tools.get('ask_user_question').execute('root-two', question, new AbortController().signal, undefined, otherChild.ctx),
      ]);
      expect(first.details.answers[0].answer).toBe('Use a Unix socket instead');
      expect(second.details.answers[0].answer).toBe('3000');
      expect(second.details.answers[0].notes).toBe('Second root only');
    } finally { await otherChild.emit('session_shutdown'); await otherRoot.emit('session_shutdown'); }

    // Questions and approvals share one queue, not competing overlays.
    const originalCustom = root.ctx.ui.custom;
    let opened!: () => void, finishQuestion!: (result: any) => void;
    const visible = new Promise<void>(resolve => { opened = resolve; });
    root.ctx.ui.custom = async () => { opened(); return new Promise(resolve => { finishQuestion = resolve; }); };
    const heldQuestion = children[0]!.tools.get('ask_user_question').execute('queued-question', question, new AbortController().signal, undefined, children[0]!.ctx);
    await visible;
    const beforeWaiting = prompts.length;
    const waitingPermission = children[1]!.emit('tool_call', { toolName: 'write', input: { path: 'queue-check.txt', content: 'not written' } });
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(prompts.length).toBe(beforeWaiting);
    finishQuestion(questionResult);
    await heldQuestion;
    await waitingPermission;
    expect(prompts.length).toBe(beforeWaiting + 1);
    root.ctx.ui.custom = originalCustom;
    for (const child of children) {
      await child.emit('before_agent_start', {});
      expect(child.pi.getActiveTools()).toContain('ask_user_question');
    }
    expect(prompts.length).toBe(5);
    answers = ['Remember permission…', 'project', 'Exact call (same arguments)'];
    const exactCall = { toolName: 'bash', input: { command: 'git status && git diff' } };
    await root.emit('tool_call', exactCall);
    const afterExact = prompts.length;
    await root.emit('tool_call', exactCall);
    expect(prompts.length).toBe(afterExact);
    const storedPath = path.join(testAgentDir, 'permissions', 'config.json');
    let stored = JSON.parse(fs.readFileSync(storedPath, 'utf8'));
    expect(stored.rules[0].exact).toBe(hash(exactCall.input));
    expect(stored.rules[0].workspace).toBe('/tmp');
    expect(fs.readFileSync(storedPath, 'utf8')).not.toContain(exactCall.input.command);
    await root.commands.get('permissions').handler(`revoke ${stored.rules[0].id}`, root.ctx);
    answers = ['Remember permission…', 'project', 'Command/subcommand patterns', options => options.find(x => x.startsWith('Subcommand scopes:'))!];
    await root.emit('tool_call', exactCall);
    const afterGlob = prompts.length;
    await children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'git status --short && git diff --stat' } });
    expect(prompts.length).toBe(afterGlob);
    stored = JSON.parse(fs.readFileSync(storedPath, 'utf8'));
    expect(stored.rules.map((r: any) => r.argv)).toEqual([['git', 'status', '**'], ['git', 'diff', '**']]);
    answers = ['Deny'];
    const rejected = await children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'git status && rm secret' } });
    expect(rejected.some(x => x?.block)).toBe(true);
    for (const rule of stored.rules) await root.commands.get('permissions').handler(`revoke ${rule.id}`, root.ctx);
    await root.emit('tool_call', { toolName: 'bash', input: { command: 'echo ok > important.txt' } });
    expect(prompts.at(-1)).toContain('echo ok > important.txt');
    const hugeText = 'HUGE_FULL_PAYLOAD '.repeat(1000);
    let inspected = '';
    root.ctx.ui.editor = async (_title: string, text: string) => { inspected = text; return undefined; };
    answers = ['View full request', 'Allow once'];
    await root.emit('tool_call', { toolName: 'edit', input: { path: 'large.ts', edits: [{ oldText: 'old', newText: hugeText }] } });
    expect(prompts.at(-1)?.length).toBeLessThan(500);
    expect(prompts.at(-1)).toContain('large.ts');
    expect(prompts.at(-1)).not.toContain('HUGE_FULL_PAYLOAD');
    expect(inspected).toContain(hugeText);

    // No focus-stealing prompt until the last keystroke is quiet. Cancellation
    // must not make a deferred child approval appear later.
    fs.mkdirSync(path.dirname(storedPath), { recursive: true });
    fs.writeFileSync(storedPath, JSON.stringify({ version: 1, rememberScope: 'project', typingIdleMs: 80, rules: [] }));
    const beforeTyping = prompts.length;
    root.type('a');
    const waiting = children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'rm -rf never-executed' } });
    await Bun.sleep(25);
    root.type('b');
    await Bun.sleep(30);
    expect(prompts.length).toBe(beforeTyping);
    await waiting;
    expect(prompts.length).toBe(beforeTyping + 1);
    const controller = new AbortController();
    children[0]!.ctx.signal = controller.signal;
    root.type('c');
    const cancelled = children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'rm another-never-executed' } });
    await Bun.sleep(10);
    controller.abort();
    expect((await cancelled).some(x => x?.block)).toBe(true);
    await Bun.sleep(90);
    expect(prompts.length).toBe(beforeTyping + 1);
    children[0]!.ctx.signal = new AbortController().signal;
    answers = ['Allow all for this session…'];
    const sessionGrant = await root.emit('tool_call', { toolName: 'bash', input: { command: 'rm session-grant-check' } });
    expect(sessionGrant.every(x => x === undefined)).toBe(true);
    const afterSessionGrant = prompts.length;
    await children[1]!.emit('tool_call', { toolName: 'bash', input: { command: 'rm another-session-check' } });
    expect(prompts.length).toBe(afterSessionGrant);
    fs.writeFileSync(storedPath, JSON.stringify({ version: 1, rememberScope: 'project', rules: [{ id: 'always-deny', action: 'deny', tool: 'bash', exact: hash({ command: 'rm protected-session-check' }) }] }));
    expect((await children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'rm protected-session-check' } })).some(x => x?.block)).toBe(true);
    expect(fs.readFileSync(storedPath, 'utf8')).not.toContain('allowSession');
    await root.commands.get('permissions').handler('revoke-session', root.ctx);
    await root.emit('tool_call', { toolName: 'bash', input: { command: 'rm revocation-check' } });
    expect(prompts.length).toBe(afterSessionGrant + 1);
    await root.emit('session_shutdown');
    const closed = await children[0]!.emit('tool_call', { toolName: 'bash', input: { command: 'git status' } });
    expect(closed.some(x => x?.block === true)).toBe(true);
    const unanswered = await children[0]!.tools.get('ask_user_question').execute('closed-question', question, new AbortController().signal, undefined, children[0]!.ctx);
    expect(unanswered.details.cancelled).toBe(true);
    expect(unanswered.details.answers).toEqual([]);
  } finally {
    await root.emit('session_shutdown');
    for (const child of children) await child.emit('session_shutdown');
  }
}, 30000);

test('installed Pi SDK loads the extension through its real loader and blocks unmanaged headless writes', async () => {
  const { DefaultResourceLoader, SettingsManager, createAgentSession, SessionManager } = await import('@earendil-works/pi-coding-agent');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permissions-sdk-'));
  let session: any;
  try {
    const settingsManager = SettingsManager.inMemory({ packages: [] });
    const loader = new DefaultResourceLoader({ cwd: dir, agentDir: dir, settingsManager,
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
      additionalExtensionPaths: [path.join(import.meta.dir, 'index.ts')],
    });
    await loader.reload();
    expect(loader.getExtensions().errors).toEqual([]);
    const created = await createAgentSession({ cwd: dir, agentDir: dir, settingsManager, resourceLoader: loader, tools: [], sessionManager: SessionManager.inMemory() });
    session = created.session;
    const errors: string[] = [];
    await session.bindExtensions({ mode: 'print', onError: (error: any) => errors.push(error.message) });
    const result = await session.extensionRunner.emitToolCall({ type: 'tool_call', toolCallId: 'offline-check', toolName: 'write', input: { path: 'never-written.txt', content: 'x' } });
    expect(result?.block).toBe(true);
    expect(fs.existsSync(path.join(dir, 'never-written.txt'))).toBe(false);
    expect(errors).toEqual([]);
    const questionTool = session.extensionRunner.getToolDefinition('ask_user_question');
    expect(questionTool).toBeDefined();
    const signal = new AbortController().signal;
    const unanswered = await questionTool.execute('headless-question', { questions: [{ question: 'Which port?', header: 'Port', options: [{ label: '8080', description: 'Development' }, { label: '3000', description: 'Alternative' }] }] }, signal, undefined, session.extensionRunner.createToolContext('headless-question', signal));
    expect(unanswered.details.cancelled).toBe(true);
    expect(unanswered.details.answers).toEqual([]);
    await session.extensionRunner.emit({ type: 'session_shutdown' });
  } finally { session?.dispose(); fs.rmSync(dir, { recursive: true, force: true }); }
}, 30000);
