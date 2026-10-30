import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';
import type { WorkerOwner } from './rpc.ts';
export const WORKER_ENTRY = 'local-workers:state:v1';
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(value);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export interface OwnedWorkerRun {
  runId: string; sessionId: string; agent: string; asyncDir?: string;
  source: 'native-event' | 'branch'; revivedFrom?: string;
}
export interface NamedWorker extends OwnedWorkerRun {
  name: string;
  operation?: { id: string; kind: 'resume' | 'steer'; state: 'pending' | 'uncertain'; candidate?: OwnedWorkerRun };
}
const nameValid = (name: unknown): name is string => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name);
function validRun(value: unknown, owner: WorkerOwner): value is OwnedWorkerRun {
  return record(value) && id(value.runId) && value.sessionId === owner.sessionId && typeof value.agent === 'string' && value.agent.length > 0 && value.agent.length <= 160
    && (value.source === 'native-event' || value.source === 'branch')
    && (value.asyncDir === undefined || (typeof value.asyncDir === 'string' && value.asyncDir.length <= 4096 && isAbsolute(value.asyncDir) && !/[\x00-\x1f\x7f]/.test(value.asyncDir)));
}

/** Names are aliases, never authority; only current-branch native evidence adds runs. */
export class WorkerRegistry {
  private owned = new Map<string, OwnedWorkerRun>();
  private workers = new Map<string, NamedWorker>();
  constructor(readonly owner: WorkerOwner, entries: readonly unknown[], private append: (entry: unknown) => void) {
    for (const entry of entries) {
      if (!record(entry) || entry.version !== 1 || entry.sessionId !== owner.sessionId || entry.sessionFile !== owner.sessionFile || !Array.isArray(entry.workers) || entry.workers.length > 32) continue;
      for (const raw of entry.workers) {
        if (!validRun(raw, owner) || !record(raw) || !nameValid(raw.name)) continue;
        const operation = raw.operation;
        if (operation !== undefined && (!record(operation) || !id(operation.id) || !['resume', 'steer'].includes(String(operation.kind)) || !['pending', 'uncertain'].includes(String(operation.state)))) continue;
        if (record(operation) && operation.candidate !== undefined && (!validRun(operation.candidate, owner) || operation.candidate.revivedFrom !== raw.runId || operation.candidate.agent !== raw.agent)) continue;
        const worker: NamedWorker = { ...structuredClone(raw), name: raw.name };
        // An in-flight journal may have survived a lost receipt or reload; never replay it.
        if (worker.operation) worker.operation.state = 'uncertain';
        const previous = this.workers.get(worker.name);
        if (previous && previous.runId !== worker.runId && worker.revivedFrom !== previous.runId) continue;
        this.owned.set(worker.runId, worker); this.workers.set(worker.name, worker); this.trim();
      }
    }
  }
  observe(run: unknown): void {
    if (!validRun(run, this.owner)) return;
    this.owned.set(run.runId, structuredClone(run)); this.trim();
  }
  runs(): OwnedWorkerRun[] { return structuredClone([...this.owned.values()]); }
  list(): NamedWorker[] { return structuredClone([...this.workers.values()]); }
  bind(name: string, runId: string): void {
    if (!nameValid(name)) throw new Error('Worker name: 1–32 letters, digits, underscore or dash; start with a letter');
    const run = this.owned.get(runId);
    if (!run) throw new Error('Exact current-branch owned native run required');
    const previous = this.workers.get(name);
    if (previous) { if (previous.runId === runId) return; throw new Error('Worker name is already bound'); }
    if (this.workers.size >= 32) throw new Error('Session worker-name limit reached');
    this.workers.set(name, { ...run, name }); this.save();
  }
  get(name: string): NamedWorker {
    const worker = this.workers.get(name);
    if (!worker) throw new Error('Unknown worker name');
    return structuredClone(worker);
  }
  begin(name: string, kind: 'resume' | 'steer'): string {
    const worker = this.get(name);
    if (worker.operation) throw new Error(`Previous operation is ${worker.operation.state}; inspect native evidence before continuing`);
    const operation = { id: randomUUID(), kind, state: 'pending' as const };
    this.workers.set(name, { ...worker, operation }); this.save(); return operation.id;
  }
  rememberContinuation(name: string, operationId: string, candidate: OwnedWorkerRun): void {
    const worker = this.get(name);
    if (worker.operation?.id !== operationId || worker.operation.kind !== 'resume' || !validRun(candidate, this.owner) || candidate.revivedFrom !== worker.runId || candidate.agent !== worker.agent || candidate.runId === worker.runId) throw new Error('Uncorrelated continuation candidate');
    worker.operation.candidate = structuredClone(candidate); this.workers.set(name, worker); this.save();
  }
  settle(name: string, operationId: string, replacement?: OwnedWorkerRun): void {
    const worker = this.get(name);
    if (worker.operation?.id !== operationId) throw new Error('Uncorrelated worker receipt');
    if (worker.operation.kind === 'resume' && !replacement) throw new Error('Continuation needs verified lineage');
    if (replacement && (!validRun(replacement, this.owner) || replacement.revivedFrom !== worker.runId || replacement.runId === worker.runId || replacement.agent !== worker.agent)) throw new Error('Unverified continuation lineage');
    const next = { ...(replacement ?? worker), name };
    delete (next as NamedWorker).operation;
    this.owned.set(next.runId, next); this.workers.set(name, next); this.trim(); this.save();
  }
  fail(name: string, operationId: string, uncertain: boolean): void {
    const worker = this.get(name);
    if (worker.operation?.id !== operationId) throw new Error('Uncorrelated worker failure');
    if (uncertain) worker.operation.state = 'uncertain'; else delete worker.operation;
    this.workers.set(name, worker); this.save();
  }
  private trim(): void {
    const keep = new Set([...this.workers.values()].flatMap(worker => [worker.runId, worker.operation?.candidate?.runId]));
    for (const runId of this.owned.keys()) {
      if (this.owned.size <= 64) break;
      if (!keep.has(runId)) this.owned.delete(runId);
    }
  }
  private save(): void {
    this.append({ version: 1, ...this.owner, workers: this.list() });
  }
}
