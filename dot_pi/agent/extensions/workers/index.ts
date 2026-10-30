import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { getAgentDir, DynamicBorder, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { ScrollView, matchesKey, truncateToWidth, wrapTextWithAnsi, type TuiMouseEvent } from '@earendil-works/pi-tui';
import { registerSidebarPanel } from '../atelier/src/sidebar-panels.ts';
import { withAbortUI } from '../permissions/questions.ts';
import { createWorkerRpc, WorkerRpcError, type WorkerOwner } from './rpc.ts';
import { WorkerRegistry, WORKER_ENTRY, type NamedWorker, type OwnedWorkerRun } from './state.ts';
import { readExactArtifact, readWorkerEvidence, workerExpiryDelay, record, WorkerEvidenceAliases, formatWorkerHandoff, safeWorkerText, type WorkerEvidence, type WorkerEvidenceAlias } from './evidence.ts';
const REF_ENTRY = 'local-workers:artifact:v1';
const object = (value: unknown): Record<string, unknown> => record(value) ? value : {};
const array = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.slice(0, 64).filter(record) : [];
const runId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(value);
function nativeRecords(entry: Record<string, unknown>): Record<string, unknown>[] {
  const message = object(entry.message), details = object(entry.details ?? message.details);
  if (entry.type === 'message' && message.role === 'toolResult' && message.toolName === 'subagent') return [details];
  if ((entry.customType ?? message.customType) === 'subagent-notify') return array(details.runs);
  return [];
}
interface Active {
  ctx: ExtensionContext; owner: WorkerOwner; abort: AbortController; state: WorkerRegistry;
  rpc: ReturnType<typeof createWorkerRpc>; aliases: WorkerEvidenceAliases;
  panel: ReturnType<typeof registerSidebarPanel>; evidence: Map<string, WorkerEvidence>;
  waits: Set<string>; refresh?: Promise<void>; dirty: boolean; deadline?: ReturnType<typeof setTimeout>; busy: boolean;
  supervisor?: (runId: string, agent: string, index: number) => string;
}
export default function workers(pi: ExtensionAPI): void {
  let active: Active | undefined;
  const valid = (session: Active) => active === session && !session.abort.signal.aborted;
  const branch = (session: Active): Record<string, unknown>[] => session.ctx.sessionManager.getBranch().slice(-512).map(entry => object(entry));
  const matches = (session: Active, owner: unknown) => owner === session.owner.sessionId || (session.owner.sessionFile !== null && owner === session.owner.sessionFile);
  function publish(session: Active): void {
    if (!valid(session)) return;
    const named = session.state.list();
    const human = { active: false }; pi.events.emit('local-permissions:prompt-state', human);
    const rows = [
      ...(session.waits.size || human.active ? [{ text: 'Session · Waiting for human', role: 'warning' as const }] : []),
      ...named.slice(0, 6).map(worker => {
        const evidence = session.evidence.get(worker.runId);
        const state = worker.operation ? worker.operation.state : evidence?.wait === 'owner' ? 'Waiting for owner' : evidence?.state ?? 'unknown';
        const delivery = evidence?.deliveries.at(-1);
        return { text: safeWorkerText(`${worker.name} · ${state}${delivery ? ` · ${delivery.state}` : ''}`, 150), role: 'primary' as const };
      }),
      ...(named.length > 6 ? [{ text: `+${named.length - 6} more`, role: 'dim' as const }] : []),
      { text: named.length ? '/workers · names / evidence / controls' : 'No named workers · /workers', role: 'muted' as const },
    ];
    session.panel.update({ id: 'workers:owned', title: 'Workers', rows });
  }
  function stop(): void {
    const session = active; active = undefined;
    if (!session) return;
    session.abort.abort(); clearTimeout(session.deadline); session.rpc.dispose(); session.panel.dispose();
  }
  function addReference(session: Active, worker: NamedWorker, kind: WorkerEvidenceAlias['kind'], file: unknown, save = true): void {
    if (typeof file !== 'string' || !path.isAbsolute(file)) return;
    const reference = { runId: worker.runId, sessionId: session.owner.sessionId, path: file, root: path.dirname(file) };
    try {
      const before = session.aliases.list().length;
      session.aliases.add(worker, kind, reference);
      if (save && session.aliases.list().length !== before && valid(session)) pi.appendEntry(REF_ENTRY, { version: 1, ...session.owner, aliases: session.aliases.list() });
    } catch { /* An unsafe/unavailable artifact never becomes a readable alias. */ }
  }
  async function refresh(session: Active): Promise<void> {
    if (!valid(session)) return;
    if (session.refresh) { session.dirty = true; return session.refresh; }
    session.refresh = (async () => {
      do {
      session.dirty = false;
      const entries = branch(session);
      const candidates = new Map(session.state.list().filter(run => run.asyncDir).map(run => [run.runId, run.asyncDir!]));
      for (const details of entries.flatMap(nativeRecords).reverse()) {
        const id = details.asyncId ?? details.runId;
        if (runId(id) && typeof details.asyncDir === 'string' && !candidates.has(id) && candidates.size < 64) candidates.set(id, details.asyncDir);
      }
      // Only native references already present on THIS branch can establish authority.
      for (const [id, directory] of candidates) {
        try {
          const status: unknown = JSON.parse(await readExactArtifact(path.join(directory, 'status.json'), directory, session.abort.signal));
          if (!valid(session)) return;
          if (!record(status) || status.runId !== id || !matches(session, status.sessionId) || status.mode !== 'single') continue;
          const agent = array(status.steps)[0]?.agent;
          if (typeof agent !== 'string') continue;
          session.state.observe({ runId: id, sessionId: session.owner.sessionId, agent, asyncDir: directory, source: 'branch',
            ...(typeof status.revivedFrom === 'string' ? { revivedFrom: status.revivedFrom } : {}) });
        } catch { /* Missing/foreign artifacts remain unavailable, not authoritative. */ }
      }
      const requests: unknown[] = [], replies: unknown[] = [];
      for (const entry of entries) {
        const message = object(entry.message);
        const type = entry.customType ?? message.customType;
        const details = object(entry.details ?? message.details ?? entry.data);
        if (type === 'subagent_supervisor_request') requests.push({ ...details, type: 'subagent.supervisor.request', id: details.id ?? details.requestId, orchestratorSessionId: session.owner.sessionId, present: false });
        if (type === 'subagent_supervisor_reply') replies.push(details);
      }
      for (const worker of session.state.list()) {
        const evidence = await readWorkerEvidence(worker, session.owner, { signal: session.abort.signal, supervisorDirectory: session.supervisor, requests, replies });
        if (!valid(session)) return;
        session.evidence.set(worker.runId, evidence);
        if (worker.asyncDir) {
          addReference(session, worker, 'metadata', path.join(worker.asyncDir, 'status.json'));
          addReference(session, worker, 'transcript', path.join(worker.asyncDir, `subagent-log-${worker.runId}.md`));
        }
        for (const entry of entries) {
          for (const details of nativeRecords(entry)) if ((details.asyncId ?? details.runId) === worker.runId) {
            for (const result of [...array(details.results), ...array(details.childOutputs)]) {
              const paths = object(result.artifactPaths);
              addReference(session, worker, 'report', paths.outputPath ?? result.outputArtifactPath ?? result.savedOutputPath);
              addReference(session, worker, 'transcript', paths.jsonlPath);
              addReference(session, worker, 'metadata', paths.metadataPath);
            }
          }
        }
      }
      if (!valid(session)) return;
      clearTimeout(session.deadline);
      const named = session.state.list();
      const current = new Set(named.map(worker => worker.runId));
      for (const id of session.evidence.keys()) if (!current.has(id)) session.evidence.delete(id);
      const delay = workerExpiryDelay(named, session.evidence);
      if (delay !== undefined) session.deadline = setTimeout(() => { void refresh(session); }, delay);
      publish(session);
      } while (session.dirty && valid(session));
    })().finally(() => { session.refresh = undefined; });
    return session.refresh;
  }
  async function start(ctx: ExtensionContext): Promise<void> {
    stop();
    if (!ctx.hasUI || ctx.mode !== 'tui') return;
    const id = ctx.sessionManager.getSessionId(); if (!id) return;
    const owner = { sessionId: id, sessionFile: ctx.sessionManager.getSessionFile() ?? null };
    const abort = new AbortController();
    const entries = ctx.sessionManager.getBranch().flatMap(entry => entry.type === 'custom' && entry.customType === WORKER_ENTRY ? [entry.data] : []);
    const state = new WorkerRegistry(owner, entries, data => { if (active?.abort === abort && !abort.signal.aborted) pi.appendEntry(WORKER_ENTRY, data); else throw new Error('Worker session closed'); });
    const saved = ctx.sessionManager.getBranch().flatMap(entry => entry.type === 'custom' && entry.customType === REF_ENTRY && record(entry.data) && entry.data.version === 1 && entry.data.sessionId === owner.sessionId && entry.data.sessionFile === owner.sessionFile ? [entry.data.aliases] : []).at(-1);
    const panel = registerSidebarPanel(pi, { id: 'workers:owned', title: 'Workers', rows: ['No named workers · /workers'] });
    const session: Active = { ctx, owner, abort, state, panel, rpc: createWorkerRpc(pi.events, owner, abort.signal), aliases: new WorkerEvidenceAliases(owner, Array.isArray(saved) ? saved : []), evidence: new Map(), waits: new Set(), dirty: false, busy: false };
    active = session;
    try {
      const native = await import(path.join(getAgentDir(), 'npm/node_modules/pi-subagents/src/intercom/native-supervisor-channel.js'));
      if (valid(session) && typeof native.resolveSupervisorChannelDir === 'function') session.supervisor = native.resolveSupervisorChannelDir;
    } catch { /* Without native mailbox access, owner waiting stays unknown. */ }
    if (valid(session)) await refresh(session);
  }
  async function verifyContinuation(session: Active, worker: NamedWorker, candidate: OwnedWorkerRun): Promise<OwnedWorkerRun> {
    if (!candidate.asyncDir) throw new WorkerRpcError('Continuation directory unavailable', true);
    let proof: unknown;
    try { proof = JSON.parse(await readExactArtifact(path.join(candidate.asyncDir, 'status.json'), candidate.asyncDir, session.abort.signal)); }
    catch { throw new WorkerRpcError('Native continuation metadata unavailable; inspect Fleet and reconcile later', true); }
    if (!valid(session) || !record(proof) || proof.runId !== candidate.runId || proof.revivedFrom !== worker.runId || proof.mode !== 'single' || array(proof.steps)[0]?.agent !== worker.agent || !matches(session, proof.sessionId))
      throw new WorkerRpcError('Continuation lineage is unverified; inspect Fleet and reconcile later', true);
    return { ...candidate, revivedFrom: worker.runId };
  }
  function nativeFleet(session: Active): void {
    if (!session.ctx.ui.getEditorText()) session.ctx.ui.setEditorText('/subagents-fleet');
    session.ctx.ui.notify('Use /subagents-fleet for native inspect / reply / stop. Existing draft is preserved.', 'info');
  }
  async function show(session: Active, title: string, content: string): Promise<void> {
    const text = content.slice(0, 65_536).split('\n', 10_001);
    const capped = content.length > 65_536 || text.length > 10_000;
    const report = (text.slice(0, 10_000).join('\n') + (capped ? '\nPreview capped at 64 KiB / 10,000 lines; the canonical file retains the full report.' : ''))
      .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
    await withAbortUI(session.ctx.ui, session.abort.signal).custom<void>((tui, theme, _keys, done) => {
      let cachedWidth = -1, lines: string[] = [], page = 1;
      const scroll = new ScrollView({ render(width) { if (width !== cachedWidth) { cachedWidth = width; lines = wrapTextWithAnsi(report, Math.max(1, width)); } return lines; }, invalidate() { cachedWidth = -1; } }, { scrollbar: 'hidden' });
      const border = new DynamicBorder(text => theme.fg('borderAccent', text));
      return {
        render(width: number) {
          if (width <= 0) return [];
          const rows = Math.max(1, Math.min(tui.terminal.rows - 2, Math.floor(tui.terminal.rows * .85)));
          page = Math.max(1, rows - 4); const body = scroll.render(width); scroll.updateLayout(body.length, page, () => tui.requestRender());
          return [...border.render(width), truncateToWidth(theme.fg('accent', safeWorkerText(title, 256)), width), ...body.slice(scroll.scrollTop, scroll.scrollTop + page),
            truncateToWidth('Esc close · ↑↓ / PgUp/PgDn · Home/End · read only', width), ...border.render(width)].slice(0, rows);
        }, invalidate() { scroll.invalidate(); },
        handleMouse(event: TuiMouseEvent) {
          if (event.type !== 'wheel' || event.shift || event.alt || event.ctrl) return;
          scroll.scrollBy(event.wheelDelta ?? 0); return { handled: true, render: true };
        },
        handleInput(data: string) {
          if (matchesKey(data, 'escape') || matchesKey(data, 'ctrl+c')) done();
          else if (matchesKey(data, 'up')) scroll.scrollBy(-1); else if (matchesKey(data, 'down')) scroll.scrollBy(1);
          else if (matchesKey(data, 'pageUp')) scroll.scrollBy(-page); else if (matchesKey(data, 'pageDown')) scroll.scrollBy(page);
          else if (matchesKey(data, 'home')) scroll.scrollToStart(); else if (matchesKey(data, 'end')) scroll.scrollToEnd(); tui.requestRender();
        },
      };
    }, { overlay: true, overlayOptions: { anchor: 'center', width: '92%', maxHeight: '85%', margin: 1 } });
  }
  pi.registerCommand('workers', { description: 'Name owned native workers; continue, guide, inspect evidence or open native Fleet', handler: async (_args, ctx) => {
    const session = active;
    if (!session || session.busy || !valid(session) || ctx.sessionManager.getSessionId() !== session.owner.sessionId) return;
    const query = { active: false }; pi.events.emit('local-permissions:prompt-state', query);
    if (query.active) { ctx.ui.notify('Finish the active approval/question before opening workers.', 'warning'); return; }
    session.busy = true; const lease = 'workers:' + randomUUID(); pi.events.emit('local-permissions:ui-lease', { id: lease, active: true });
    const ui = withAbortUI(ctx.ui, session.abort.signal);
    try {
      await refresh(session); if (!valid(session)) return;
      const names = session.state.list().map(worker => worker.name);
      const options = [...names, 'Name existing owned worker', 'Native Fleet', 'Refresh status'];
      const selected = await ui.select('Workers · native ownership retained', options);
      if (!valid(session) || !selected || !options.includes(selected)) return;
      if (selected === 'Native Fleet') { nativeFleet(session); return; }
      if (selected === 'Refresh status') { await refresh(session); return; }
      if (selected === 'Name existing owned worker') {
        const runs = session.state.runs().filter(run => run.asyncDir);
        if (!runs.length) { ctx.ui.notify('No exact owned native runs recorded on this branch. Use native Fleet for other runs.', 'info'); return; }
        const id = await ui.select('Choose exact owned native run', runs.map(run => run.runId));
        if (!valid(session) || !id || !runs.some(run => run.runId === id)) return;
        const name = await ui.input('Worker name (1–32 letters/digits/_/-; start with a letter)');
        if (!valid(session) || name === undefined) return;
        session.state.bind(name.trim(), id); await refresh(session); return;
      }
      const worker = session.state.get(selected);
      const action = await ui.select(`${worker.name} · ${worker.runId}`, ['Continue', 'Send guidance', 'Evidence / handoff', ...(worker.operation?.kind === 'resume' ? ['Reconcile continuation'] : []), 'Native Fleet']);
      if (!valid(session)) return;
      if (action === 'Native Fleet') { nativeFleet(session); return; }
      if (action === 'Reconcile continuation' && worker.operation?.kind === 'resume') {
        const candidates = worker.operation.candidate ? [worker.operation.candidate] : session.state.runs().filter(run => run.revivedFrom === worker.runId);
        if (candidates.length !== 1) throw new Error('No unique correlated continuation evidence yet; inspect native Fleet, then refresh. Do not relaunch.');
        const replacement = await verifyContinuation(session, worker, candidates[0]);
        if (!valid(session)) return;
        session.state.settle(worker.name, worker.operation.id, replacement);
        if (worker.asyncDir) addReference(session, session.state.get(worker.name), 'report', path.join(worker.asyncDir, 'worker-report-' + worker.operation.id + '.md'), true);
        await refresh(session); return;
      }
      if (action === 'Evidence / handoff') {
        const aliases = session.aliases.list().filter(alias => alias.label.startsWith(worker.name + '/'));
        const choices = ['Structured handoff', ...aliases.map(alias => alias.label)];
        const label = await ui.select('Evidence · original native paths retained', choices);
        if (!valid(session) || !label || !choices.includes(label)) return;
        if (label === 'Structured handoff') await show(session, worker.name + ' handoff', formatWorkerHandoff(worker, session.evidence.get(worker.runId) ?? { state: 'unknown', answered: [], deliveries: [] }, aliases));
        else { const artifact = aliases.find(alias => alias.label === label)!; await show(session, label, `Native run: ${artifact.runId}\nFile: ${artifact.path}\n\n${await session.aliases.read(label, session.owner, session.abort.signal)}`); }
        return;
      }
      if (action !== 'Continue' && action !== 'Send guidance') return;
      const message = await ui.input(action === 'Continue' ? 'Continue this native worker (original context/loadout retained)' : 'Guidance (receipt is not compliance)');
      if (!valid(session) || !message?.trim()) return;
      if (!worker.asyncDir) throw new Error('Native artifact/continuation identity unavailable');
      const operation = session.state.begin(worker.name, action === 'Continue' ? 'resume' : 'steer'); publish(session);
      try {
        const output = path.join(worker.asyncDir, 'worker-report-' + operation + '.md');
        const result = await session.rpc.call(action === 'Continue' ? 'resume' : 'steer', { id: worker.runId, message, ...(action === 'Continue' ? { output, outputMode: 'file-only' } : { mode: 'auto' }) });
        if (!valid(session)) return;
        const details = object(result.details);
        if (action === 'Continue') {
          if (!runId(details.asyncId) || typeof details.asyncDir !== 'string') throw new WorkerRpcError('Continuation receipt lacks exact native identity; inspect Fleet', true);
          const candidate: OwnedWorkerRun = { runId: details.asyncId, agent: worker.agent, sessionId: session.owner.sessionId, source: 'branch', asyncDir: details.asyncDir, revivedFrom: worker.runId };
          session.state.rememberContinuation(worker.name, operation, candidate);
          const replacement = await verifyContinuation(session, worker, candidate);
          if (!valid(session)) return;
          session.state.settle(worker.name, operation, replacement);
          addReference(session, session.state.get(worker.name), 'report', output, true);
        } else {
          const receipt = object(details.steering);
          if (receipt.sourceRunId !== worker.runId || !runId(receipt.requestId)) throw new WorkerRpcError('Guidance receipt is uncorrelated; inspect Fleet', true);
          session.state.settle(worker.name, operation);
          ctx.ui.notify(`Native guidance ${safeWorkerText(receipt.state, 32)} · ${receipt.requestId}. Not proof of compliance.`, 'info');
        }
      } catch (error) {
        if (valid(session)) session.state.fail(worker.name, operation, !(error instanceof WorkerRpcError) || error.uncertain);
        throw error;
      } finally { if (valid(session)) await refresh(session); }
    } catch (error) { if (valid(session)) ctx.ui.notify(safeWorkerText(String(error), 512), 'error'); }
    finally { session.busy = false; pi.events.emit('local-permissions:ui-lease', { id: lease, active: false }); }
  } });
  const restart = async (_event: unknown, ctx: ExtensionContext) => { await start(ctx); };
  pi.on('session_start', restart); pi.on('session_tree', restart); pi.on('session_compact', restart);
  pi.on('session_shutdown', stop);
  const update = async () => { if (active) await refresh(active); };
  pi.on('tool_result', update); pi.on('message_end', update); pi.on('agent_end', update);
  for (const event of ['subagent:async-started', 'subagent:async-complete', 'subagent:child-status', 'subagent:control-event', 'subagent:steering-notice']) pi.events.on(event, () => { if (active) void refresh(active); });
  pi.events.on('local-permissions:human-wait:v1', value => {
    const session = active;
    if (!session || !record(value) || value.version !== 1 || value.sessionId !== session.owner.sessionId || typeof value.waitId !== 'string' || value.waitId.length > 128) return;
    if (value.active === true && session.waits.size < 32) session.waits.add(value.waitId); else if (value.active === false) session.waits.delete(value.waitId);
    publish(session);
  });
}
