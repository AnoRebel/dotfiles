import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { assess, analyzeCommand, canonicalTarget, hash, validateConfig, subcommandPattern, type Config, type Request, type Rule } from './policy.ts';
import { serve, forwardDecision, forwardQuestion, isQuestionReply, type Route, type QuestionReply, type PermissionDecision } from './bridge.ts';
import { PermissionPrompt, type PromptReply } from './prompt.ts';
import { loadQuestionTool, cancelledQuestion, withAbortUI } from './questions.ts';

const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), '.pi', 'agent');
const storage = path.join(agentDir, 'permissions');
const configFile = path.join(storage, 'config.json');
const self = fileURLToPath(import.meta.url);
const instanceEvent = 'local-permissions:instance:v1';
const mcpEvent = 'pi-mcp-adapter:tool-approval-request';
const READ_TOOLS = new Set(['ask_user_question', 'read', 'grep', 'find', 'ls', 'symbol_search', 'module_report', 'read_symbol', 'read_enclosing', 'project_report', 'effective_config', 'lens_diagnostics', 'pi_lens_activate_tools', 'subagents_enable', 'contact_supervisor', 'subagent_supervisor', 'bg_status', 'bg_logs', 'bg_result', 'ctx_search', 'ctx_stats']);
const READ_LSP = new Set(['definition', 'typeDefinition', 'declaration', 'references', 'hover', 'signatureHelp', 'documentSymbol', 'findSymbol', 'workspaceSymbol', 'implementation', 'prepareCallHierarchy', 'incomingCalls', 'outgoingCalls', 'workspaceDiagnostics', 'capabilities']);

function load(): Config {
  try { return validateConfig(JSON.parse(fs.readFileSync(configFile, 'utf8'))); }
  catch (error: any) { if (error.code === 'ENOENT') return { version: 1, rememberScope: 'project', rules: [] }; throw error; }
}
function updateConfig(change: (current: Config) => Config): void {
  fs.mkdirSync(storage, { recursive: true, mode: 0o700 });
  // Fail closed on contention: no polling, lost updates, or stale-lock guessing.
  const lockPath = configFile + '.lock';
  const lock = fs.openSync(lockPath, 'wx', 0o600);
  const temp = configFile + '.' + crypto.randomUUID();
  try {
    fs.writeFileSync(lock, String(process.pid));
    const config = validateConfig(change(load()));
    fs.writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, configFile);
  } finally {
    fs.closeSync(lock); fs.unlinkSync(lockPath);
    try { fs.unlinkSync(temp); } catch {}
  }
}
function display(value: string): string {
  // Terminal control sequences from tool arguments must not become UI commands.
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
function permissionTitle(request: Request): string {
  const { tool, input } = request;
  const detail = typeof input.command === 'string' ? input.command :
    typeof input.path === 'string' ? `File: ${input.path}\n${tool === 'edit' ? `${Array.isArray(input.edits) ? input.edits.length : 1} replacement(s)` : `${String(input.content ?? '').length} characters`}` :
    JSON.stringify(input);
  const columns = process.stdout.columns ?? 80, rows = process.stdout.rows ?? 24;
  // Reserve room for choices, help, borders and footer. Full payload belongs
  // in the explicit scrollable inspector, never the select dialog's title.
  const maxLines = Math.max(2, Math.min(4, rows - 16));
  const maxChars = Math.max(10, Math.floor((columns - 8) / 2)); // safe even for wide Unicode
  return [`${request.label ?? 'Main agent'} · ${tool}`, ...detail.split('\n'), `In: ${request.cwd}`]
    .slice(0, maxLines).map(line => {
      const text = display(line);
      return text.length <= maxChars ? text : text.slice(0, maxChars - 3) + '...';
    }).join('\n');
}
function safeTool(tool: string, input: Record<string, unknown>): boolean {
  if (READ_TOOLS.has(tool)) return true;
  if (tool === 'lsp_navigation') return READ_LSP.has(String(input.operation));
  if (tool === 'intercom') return ['list', 'list-cwd', 'status', 'pending', 'send', 'ask', 'reply', 'cancel'].includes(String(input.action)) && input.openProjectPaneIfMissing !== true;
  if (tool === 'ast_grep_search' || tool === 'ast_grep_outline') return true;
  return false; // Unverified readOnlyHint is not a permission grant.
}

/** Public locally: required child carriers attach to the SAME session event bus,
 * not process.env, so foreground children cannot accidentally use another root. */
export async function attach(pi: ExtensionAPI, suppliedRoute?: Route, carrier?: string): Promise<void> {
  let existing: { route: (value: Route, carrier?: string) => void } | undefined;
  pi.events.emit(instanceEvent, { claim: (value: typeof existing) => { existing = value; } });
  if (existing) { if (suppliedRoute) existing.route(suppliedRoute, carrier); return; }
  let route = suppliedRoute, childCarrier = carrier;
  let ctx: ExtensionContext | undefined;
  let active = false, stopServer: (() => Promise<void>) | undefined;
  let lifetime = new AbortController();
  let questionTool: Awaited<ReturnType<typeof loadQuestionTool>> | undefined;
  let registration: { dispose(): void } | undefined;
  let serial = Promise.resolve();
  let sessionRules: Rule[] = [];
  let allowSession = false;
  let lastInputAt = 0;
  let typingChanged: (() => void) | undefined;
  let stopTypingListener: (() => void) | undefined;
  const uiLeases = new Set<string>();
  const promptOwners = new Set<{ sessionId: string; waitId: string; kind: 'permission' | 'question' }>();
  function observeWait(owner: { sessionId: string; waitId: string; kind: string }, active: boolean): void {
    if (!owner.sessionId) return;
    try { pi.events.emit('local-permissions:human-wait:v1', { version: 1, ...owner, active }); }
    catch { /* Observers must never change an approval decision. */ }
  }
  function clearPromptOwners(): void {
    for (const owner of promptOwners) observeWait(owner, false);
    promptOwners.clear();
  }
  pi.events.on('local-permissions:prompt-state', (query: any) => {
    if (query && typeof query === 'object' && active && promptOwners.size) query.active = true;
  });
  async function withPrompt<T>(fn: () => Promise<T>, kind: 'permission' | 'question' = 'permission'): Promise<T> {
    const owner = { sessionId: ctx?.sessionManager.getSessionId() ?? '', waitId: crypto.randomUUID(), kind };
    promptOwners.add(owner); observeWait(owner, true);
    try { return await fn(); } finally { if (promptOwners.delete(owner)) observeWait(owner, false); }
  }
  pi.events.on('local-permissions:ui-lease', (value: any) => {
    if (!value || typeof value.id !== 'string' || value.id.length > 128 || typeof value.active !== 'boolean') return;
    if (value.active) uiLeases.add(value.id); else uiLeases.delete(value.id);
    typingChanged?.();
  });
  const api = { route: (value: Route, nextCarrier?: string) => { route = value; childCarrier = nextCarrier; } };
  pi.events.on(instanceEvent, (query: any) => query.claim(api));

  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = serial.then(fn, fn);
    serial = run.then(() => {}, () => {});
    return run;
  }

  async function waitForInputQuiet(signal?: AbortSignal): Promise<boolean> {
    const combined = AbortSignal.any([lifetime.signal, ...(signal ? [signal] : [])]);
    const delay = load().typingIdleMs ?? 1000;
    if (!active || combined.aborted) return false;
    if (!uiLeases.size && Date.now() - lastInputAt >= delay) return true;
    ctx?.ui.setStatus('permissions-pending', 'Prompt waiting · typing or another dialog is active');
    return new Promise(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ready: boolean) => {
        if (timer) clearTimeout(timer);
        combined.removeEventListener('abort', cancel);
        if (typingChanged === schedule) typingChanged = undefined;
        ctx?.ui.setStatus('permissions-pending', undefined);
        resolve(ready && active && !combined.aborted);
      };
      const cancel = () => finish(false);
      const schedule = () => {
        if (timer) clearTimeout(timer);
        const remaining = lastInputAt + delay - Date.now();
        // Explicit user dialogs retain focus; their release event resumes this wait.
        if (uiLeases.size) return;
        if (remaining <= 0) finish(true);
        else timer = setTimeout(schedule, remaining);
      };
      typingChanged = schedule;
      combined.addEventListener('abort', cancel, { once: true });
      schedule();
    });
  }

  async function remember(request: Request, config: Config, signal?: AbortSignal): Promise<boolean> {
    if (!ctx?.hasUI || signal?.aborted) return false;
    const scope = await ctx.ui.select('Remember permission — scope', [
      config.rememberScope, ...['session', 'project', 'global'].filter(x => x !== config.rememberScope), 'Cancel',
    ], { signal });
    if (!scope || scope === 'Cancel' || signal?.aborted) return false;
    let draft: Omit<Rule, 'id' | 'workspace' | 'action' | 'tool'> = { exact: hash(request.input) };
    const analysis = request.tool === 'bash' ? analyzeCommand(String(request.input.command ?? '')) : undefined;
    const file = ['edit', 'write'].includes(request.tool) && typeof request.input.path === 'string' ? canonicalTarget(request.cwd, request.input.path) : undefined;
    const kinds = ['Exact call (same arguments)', ...(analysis?.broadSafe && request.input.isAgent !== true ? ['Command/subcommand patterns'] : []), ...(file ? ['File/path glob'] : []), 'Cancel'];
    const kind = await ctx.ui.select('What should this permission cover?', kinds, { signal });
    if (!kind || kind === 'Cancel') return false;
    let drafts = [draft];
    if (kind === 'Command/subcommand patterns') {
      // JSON argv preserves token boundaries; broad grants never cross &&/|/;.
      if (!analysis?.broadSafe || request.input.isAgent === true) return false;
      const initial = analysis.commands.map(c => c.argv);
      const suggested = initial.map(subcommandPattern);
      const depth = await ctx.ui.select('Choose command depth — every chained component is checked independently', [
        `Exact component arguments: ${JSON.stringify(initial)}`,
        `Subcommand scopes: ${JSON.stringify(suggested)}`,
        'Custom depth/glob patterns…', 'Cancel',
      ], { signal });
      if (!depth || depth === 'Cancel') return false;
      if (depth.startsWith('Exact component')) drafts = initial.map(argv => ({ argv }));
      else if (depth.startsWith('Subcommand scopes')) drafts = suggested.map(argv => ({ argv }));
      else {
        const input = await ctx.ui.input('Edit JSON argv patterns. * / ? = one argument; trailing ** = remaining arguments. Keep executable and subcommands literal.', JSON.stringify(suggested), { signal });
        if (!input) return false;
        try {
          const patterns = JSON.parse(input);
          if (!Array.isArray(patterns) || !patterns.length || patterns.length > 32) throw new Error('Expected 1–32 argv patterns');
          drafts = patterns.map(argv => ({ argv }));
        } catch (error) {
          ctx.ui.notify(`Invalid command patterns: ${String(error)}`, 'error');
          return false;
        }
      }
    } else if (kind === 'File/path glob') {
      const input = await ctx.ui.input('Absolute file/path glob (* = one path segment, ** = descendants). Symlinks match their resolved targets.', file, { signal });
      if (!input || !path.isAbsolute(input)) return false;
      drafts = [{ path: input }];
    }
    const rules: Rule[] = drafts.map(d => ({ ...d, id: crypto.randomUUID(), tool: request.tool, action: 'allow', ...(scope !== 'global' ? { workspace: canonicalTarget(request.cwd, '.') } : {}) }));
    validateConfig({ ...config, rules: [...config.rules, ...rules] });
    const proof = assess({ ...config, rules: [...config.rules, ...sessionRules, ...rules] }, request);
    if (proof.action !== 'allow') throw new Error('These rules do not approve this call, or a deny/ask rule takes precedence');
    if (!(await ctx.ui.confirm('Save this permission?', display(`Scope: ${scope}\n${JSON.stringify(rules.map(({ id: _id, ...rule }) => rule), null, 2)}\n\nBroad grants approve future code/flags under the displayed prefix. They are not a sandbox.`), { signal })) || signal?.aborted || !active) return false;
    if (scope === 'session') sessionRules.push(...rules);
    else {
      updateConfig(latest => ({ ...latest, rules: [...latest.rules, ...rules] }));
    }
    return true;
  }

  async function allowAllForSession(signal?: AbortSignal): Promise<boolean> {
    signal = AbortSignal.any([lifetime.signal, ...(signal ? [signal] : [])]);
    if (!active || !ctx?.hasUI || (route && !stopServer) || signal?.aborted) return false;
    if (!(await waitForInputQuiet(signal))) return false;
    const confirmed = await ctx.ui.confirm('Allow all approvals for this session?',
      'Risky writes, commands and MCP calls can run without further approval.\nIncludes managed children; explicit deny rules still block.\nMemory-only. Revoke with /permissions revoke-session.', { signal });
    if (!confirmed || !active || signal?.aborted) return false;
    allowSession = true;
    ctx.ui.setStatus('permissions', 'session-all');
    return true;
  }

  async function human(request: Request, signal: AbortSignal): Promise<PermissionDecision> {
    if (!active || signal.aborted) return { allow: false };
    const config = load();
    const result = assess({ ...config, rules: [...config.rules, ...sessionRules] }, request);
    if (result.action === 'deny') return { allow: false };
    if (result.action === 'allow' || allowSession) return { allow: true };
    if (!ctx?.hasUI || !(await waitForInputQuiet(signal))) return { allow: false };
    const owner = ctx;
    return withPrompt(async () => {
      let reply: PromptReply | undefined;
      if (owner.mode === 'tui') {
        reply = await withAbortUI(owner.ui, signal).custom<PromptReply | undefined>((tui, theme, _keys, done) =>
          new PermissionPrompt(tui, theme, request, permissionTitle(request), done),
          { overlay: true, overlayOptions: { anchor: 'center', width: '92%', maxHeight: '85%', margin: 1 } });
      } else {
        // RPC cannot render terminal components; keep explicit actions and abort-aware notes.
        const actions = ['Allow once', 'Deny', 'Remember permission…', 'Allow all for this session…', 'Other…'];
        const action = await owner.ui.select(permissionTitle(request), actions, { signal });
        if (action && actions.includes(action)) {
          const note = await owner.ui.input('Note (optional). Guidance only; Other blocks this call for revision.', '', { signal });
          if (note !== undefined && note.length <= 8192) reply = { action: action as PromptReply['action'], ...(note.trim() ? { note: note.trim() } : {}) };
        }
      }
      if (!reply || signal.aborted || !active) return { allow: false };
      const allow = reply.action === 'Allow once' ? true
        : reply.action === 'Remember permission…' ? await remember(request, config, signal)
        : reply.action === 'Allow all for this session…' ? await allowAllForSession(signal) : false;
      if (signal.aborted || !active) return { allow: false };
      return { allow, ...(reply.note ? { note: reply.note } : {}) };
    });
  }
  async function approve(request: Request, signal?: AbortSignal): Promise<PermissionDecision> {
    const combined = AbortSignal.any([lifetime.signal, ...(signal ? [signal] : [])]);
    if (!active || combined.aborted) return { allow: false };
    // Child decisions and notes return to the requesting session, never its root's model.
    if (route && !stopServer) return forwardDecision(route, request, combined);
    return enqueue(() => human(request, combined));
  }
  function feedback(request: Request, decision: PermissionDecision): void {
    if (!decision.note) return;
    pi.sendMessage({ customType: 'human-permission-note', display: true,
      content: `Human ${decision.allow ? 'allowed' : 'blocked'} ${request.tool} (request ${hash(request.input)}).\nUser guidance: ${decision.note}\nNotes do not restrict execution of an allowed call; a blocked call must be revised, not executed.`,
      details: { tool: request.tool, requestHash: hash(request.input), allow: decision.allow } },
    { triggerTurn: false });
  }
  async function humanQuestion(request: Request, signal: AbortSignal): Promise<QuestionReply> {
    if (!active || !ctx?.hasUI || signal.aborted || !questionTool) return cancelledQuestion('human UI unavailable or request cancelled');
    const next = ctx, tool = questionTool;
    const combined = AbortSignal.any([signal, lifetime.signal, ...(next.signal ? [next.signal] : [])]);
    if (combined.aborted || !(await waitForInputQuiet(combined))) return cancelledQuestion('request cancelled');
    const input = request.input;
    const params = request.label === 'Child agent' && Array.isArray(input.questions) ? {
      ...input, questions: input.questions.map(q => ({ ...q, question: `${display(request.label + ' · ' + request.cwd)}\n${display(String(q.question))}` })),
    } : input;
    return withPrompt(async () => {
    try {
      const result = await tool.execute('human-question-' + crypto.randomUUID(), params, combined, undefined,
        { ...next, ui: withAbortUI(next.ui, combined) } as Parameters<typeof tool.execute>[4]);
      return combined.aborted ? cancelledQuestion('request cancelled') : isQuestionReply(result) ? result : cancelledQuestion('invalid questionnaire result');
    } catch { return cancelledQuestion('questionnaire UI failed'); }
    }, 'question');
  }
  async function required(sessionId: string, extension: string) {
    const { registerRequiredChildExtensions } = await import(path.join(agentDir, 'npm/node_modules/pi-subagents/src/api/required-child-extensions.js'));
    registration?.dispose();
    const intercom = path.join(agentDir, 'npm/node_modules/pi-intercom/index.ts');
    registration = registerRequiredChildExtensions({ sessionId, extensions: [
      { id: 'human-permissions', path: extension },
      ...(fs.existsSync(intercom) ? [{ id: 'peer-communication', path: intercom }] : []),
    ], requireForAllRunners: true });
  }
  pi.on('session_start', async (_event, next) => {
    ctx = next; active = false; allowSession = false; lifetime.abort(); lifetime = new AbortController();
    stopTypingListener?.(); stopTypingListener = undefined; lastInputAt = 0; uiLeases.clear(); clearPromptOwners();
    if (next.hasUI && next.mode === 'tui' && typeof next.ui.onTerminalInput === 'function') {
      stopTypingListener = next.ui.onTerminalInput(() => {
        lastInputAt = Date.now(); typingChanged?.();
        return undefined; // Observe activity; never consume the user's keys.
      });
    }
    const sessionId = next.sessionManager.getSessionId();
    if (route && childCarrier) { await required(sessionId, childCarrier); active = true; return; }
    if (!next.hasUI) {
      // Unmanaged headless sessions have no human route; ask remains deny.
      await required(sessionId, self); active = true; return;
    }
    fs.mkdirSync(storage, { recursive: true, mode: 0o700 });
    const runtime = fs.mkdtempSync(path.join(storage, 'runtime-'));
    fs.chmodSync(runtime, 0o700);
    route = { socket: path.join(runtime, 'p.sock'), token: crypto.randomBytes(32).toString('hex') };
    const child = path.join(runtime, 'child.ts');
    fs.writeFileSync(child, `import { attach } from ${JSON.stringify(self)};\nexport default function(pi) { return attach(pi, ${JSON.stringify(route)}, ${JSON.stringify(child)}); }\n`, { mode: 0o600 });
    const server = await serve(route,
      (request, signal) => {
        const combined = AbortSignal.any([lifetime.signal, signal]);
        return enqueue(() => human({ ...request, label: request.label ?? 'Child agent' }, combined));
      },
      (request, signal) => enqueue(() => humanQuestion({ ...request, label: 'Child agent' }, signal)));
    stopServer = server.close;
    try { await required(sessionId, child); }
    catch (error) { await server.close(); fs.rmSync(runtime, { recursive: true, force: true }); throw error; }
    active = true;
    pi.on('session_shutdown', async () => { await server.close(); fs.rmSync(runtime, { recursive: true, force: true }); });
    next.ui.setStatus('permissions', load().mode === 'destructive' ? 'destructive' : 'strict');
  });
  pi.on('session_shutdown', () => { active = false; lifetime.abort(); uiLeases.clear(); clearPromptOwners(); stopTypingListener?.(); stopTypingListener = undefined; registration?.dispose(); registration = undefined; sessionRules = []; allowSession = false; });

  pi.on('tool_call', async (event, next) => {
    ctx = next;
    const input = event.input as Record<string, unknown>;
    const tool = event.toolName;
    if (safeTool(tool, input)) return;
    // Adapter's internal approval broker covers proxy, direct, scripts,
    // resources and iframe calls. Discovery is not an MCP tool execution.
    const metadata = pi.getAllTools().find(t => t.name === tool);
    if (metadata?.namespace?.name?.startsWith('mcp__') || tool === 'mcpScript') return;
    if (tool === 'mcp' && (!input.action || input.action === 'ui-messages') && !input.connect) return;
    let request: Request = { tool, input, cwd: next.cwd, label: stopServer ? 'Main agent' : 'Child agent' };
    if (['bg_run', 'bg_run_pi_attested', 'interactive_shell'].includes(tool) && typeof input.command === 'string') request = { ...request, tool: 'bash', label: `${request.label} · ${tool}` };
    if (tool === 'ctx_execute' && input.language === 'shell') request = { ...request, tool: 'bash', input: { ...input, command: input.code }, label: `${request.label} · ${tool}` };
    const generation = lifetime;
    try {
      const decision = await approve(request, next.signal);
      if (!generation.signal.aborted && generation === lifetime && active) {
        if (decision.allow) { feedback(request, decision); return; }
        if (decision.note) return { block: true, reason: `${tool} blocked by a human. User instruction: ${decision.note}` };
      }
    } catch (error) { if (!generation.signal.aborted) next.ui.notify(`Permission error: ${String(error)}`, 'error'); }
    return { block: true, reason: `${tool} not approved by a human (denied, cancelled, missing UI/parent, or invalid policy)` };
  });

  pi.events.on(mcpEvent, (request: any) => {
    request.claim(async () => {
      if (!ctx) return 'deny';
      const owner = ctx, generation = lifetime;
      try {
        // Definition changes must invalidate persisted tool grants. The broker
        // doesn't expose a definition hash, so bind to the effective config.
        const { loadMcpConfig } = await import(path.join(agentDir, 'npm/node_modules/pi-mcp-adapter/dist/config.js'));
        const config = loadMcpConfig(undefined, owner.cwd);
        const input = { args: request.args, serverDefinition: hash(config.mcpServers?.[request.serverName] ?? { server: request.serverName, origin: request.origin }) };
        if (generation.signal.aborted || generation !== lifetime) return 'deny';
        const pending: Request = { tool: `mcp:${request.serverName}:${request.originalToolName}`, input, cwd: owner.cwd, label: stopServer ? 'Main agent · MCP' : 'Child agent · MCP' };
        const decision = await approve(pending, request.signal);
        if (generation.signal.aborted || generation !== lifetime || !active) return 'deny';
        feedback(pending, decision);
        return decision.allow ? 'allow_once' : 'deny';
      } catch { return 'deny'; }
    });
  });

  async function toggleSession(next: ExtensionContext): Promise<void> {
    const signal = AbortSignal.any([lifetime.signal, ...(next.signal ? [next.signal] : [])]);
    await enqueue(async () => {
      if (!active || signal.aborted || !next.hasUI || (route && !stopServer)) return;
      ctx = next;
      try {
        if (!allowSession) { await withPrompt(() => allowAllForSession(signal)); return; }
        allowSession = false;
        next.ui.setStatus('permissions', load().mode ?? 'strict');
        next.ui.notify('Session-wide approval revoked', 'info');
      } catch (error) { next.ui.notify(String(error), 'error'); }
    });
  }
  pi.registerShortcut('alt+shift+a', {
    description: 'Toggle session-wide approvals (confirm to enable; explicit denies retained)',
    handler: toggleSession,
  });
  pi.registerCommand('permissions', {
    description: 'Permissions: status, check <command>, mode strict|destructive, idle <ms>, toggle (Alt+Shift+A), allow-session, revoke-session, revoke <id>, clear-session, edit, scope session|project|global',
    handler: async (args, next) => {
      if (args.trim() === 'toggle') { await toggleSession(next); return; }
      ctx = next;
      await enqueue(async () => {
        const [action, value] = args.trim().split(/\s+/);
        try {
          const config = load();
          if (action === 'check') {
            const command = args.trim().replace(/^check\s*/, '');
            if (!command) throw new Error('Use /permissions check <shell command>');
            const result = assess({ ...config, rules: [...config.rules, ...sessionRules] }, { tool: 'bash', input: { command }, cwd: next.cwd });
            next.ui.notify(display(JSON.stringify(result, null, 2)), 'info');
            return;
          }
          if (action === 'clear-session' || action === 'revoke-session') {
            allowSession = false;
            if (action === 'clear-session') sessionRules = [];
            next.ui.setStatus('permissions', config.mode ?? 'strict');
            next.ui.notify('Session-wide approval revoked' + (action === 'clear-session' ? '; session grants cleared' : ''), 'info'); return;
          }
          if (action === 'allow-session') { await withPrompt(() => allowAllForSession(next.signal)); }
          else if (action === 'mode') {
            if (!['strict', 'destructive'].includes(value ?? '')) throw new Error('Mode must be strict or destructive');
            updateConfig(latest => ({ ...latest, mode: value as Config['mode'] }));
            next.ui.setStatus('permissions', allowSession ? 'session-all' : value);
          } else if (action === 'idle') {
            if (!value || !/^\d+$/.test(value)) throw new Error('Use /permissions idle <0–5000 ms>');
            updateConfig(latest => ({ ...latest, typingIdleMs: Number(value) }));
          } else if (action === 'scope') {
            if (!['session', 'project', 'global'].includes(value ?? '')) throw new Error('Scope must be session, project or global');
            updateConfig(latest => ({ ...latest, rememberScope: value as Config['rememberScope'] }));
          } else if (action === 'revoke') {
            if (!value) throw new Error('Use /permissions revoke <id>');
            updateConfig(latest => ({ ...latest, rules: latest.rules.filter(r => r.id !== value) }));
            sessionRules = sessionRules.filter(r => r.id !== value);
          } else if (action === 'edit') {
            const text = await next.ui.editor('Permission config — saving affects future calls', JSON.stringify(config, null, 2));
            if (text !== undefined) updateConfig(() => validateConfig(JSON.parse(text)));
          } else if (action && action !== 'status') throw new Error('Use status, check <command>, mode strict|destructive, idle <ms>, toggle, allow-session, revoke-session, revoke <id>, clear-session, edit, or scope session|project|global');
          const current = load();
          next.ui.notify(`Permission config: ${configFile}\nMode: ${allowSession ? 'session-all (denies retained)' : current.mode ?? 'strict'} · typing idle: ${current.typingIdleMs ?? 1000}ms\nDefault remember scope: ${current.rememberScope}\n${JSON.stringify([...current.rules, ...sessionRules], null, 2)}`, 'info');
        } catch (error) { next.ui.notify(String(error), 'error'); }
      });
    },
  });

  // The package remains installed as our renderer library. Its ambient entry is
  // filtered in settings so there is one canonical tool, not a first-wins clash.
  try {
    questionTool = await loadQuestionTool(pi, agentDir);
    pi.registerTool({ ...questionTool,
      promptGuidelines: [...(questionTool.promptGuidelines ?? []), 'Managed child questions go directly to the original human UI; do not ask an AI supervisor to invent a human answer.'],
      execute: async (_id, params, signal, _update, next) => {
        if (!active) return cancelledQuestion('session is inactive');
        const combined = AbortSignal.any([lifetime.signal, ...(signal ? [signal] : [])]);
        if (route && !stopServer) {
          try { return await forwardQuestion(route, { tool: 'ask_user_question', input: params as Record<string, unknown>, cwd: next.cwd, label: 'Child agent' }, combined) ?? cancelledQuestion('parent unavailable'); }
          catch { return cancelledQuestion('parent unavailable'); }
        }
        ctx = next;
        return enqueue(() => humanQuestion({ tool: 'ask_user_question', input: params as Record<string, unknown>, cwd: next.cwd, label: 'Main agent' }, combined));
      },
    });
    pi.on('before_agent_start', () => {
      const tools = pi.getActiveTools();
      const available = active && (ctx?.hasUI || (route && !stopServer));
      if (available && !tools.includes('ask_user_question')) pi.setActiveTools([...tools, 'ask_user_question']);
      else if (!available && tools.includes('ask_user_question')) pi.setActiveTools(tools.filter(name => name !== 'ask_user_question'));
    });
  } catch {
    // A broken questionnaire must never disable the permission gate.
    pi.on('session_start', (_event, next) => next.ui.notify('Questionnaire renderer unavailable; permissions remain fail-closed. Ask clarification in chat instead.', 'warning'));
  }
}
export default function permissions(pi: ExtensionAPI) { return attach(pi); }
