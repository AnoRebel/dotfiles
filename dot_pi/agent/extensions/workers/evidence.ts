import { constants } from 'node:fs';
import { open, realpath, opendir } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { WorkerOwner } from './rpc.ts';
import type { OwnedWorkerRun } from './state.ts';
export const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.slice(0, 32).filter(record) : [];
const nativeId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(value);
const owned = (value: unknown, owner: WorkerOwner) => value === owner.sessionId || (owner.sessionFile !== null && value === owner.sessionFile);
const states = new Set(['queued', 'running', 'complete', 'failed', 'partial', 'paused', 'stopped', 'rejected']);
const deliveryStates = new Set(['scheduled', 'pending', 'routed', 'queued', 'delivered', 'late', 'failed', 'recovered']);
export interface WorkerEvidence {
  state: string;
  wait?: 'owner';
  deadline?: number;
  answered: string[];
  deliveries: { requestId: string; index: number; state: string }[];
  status?: Record<string, unknown>;
  error?: string;
}

export function workerExpiryDelay(workers: readonly Pick<OwnedWorkerRun, 'runId'>[], evidence: ReadonlyMap<string, WorkerEvidence>, now = Date.now()): number | undefined {
  const deadlines = workers.flatMap(worker => {
    const deadline = evidence.get(worker.runId)?.deadline;
    return typeof deadline === 'number' && Number.isFinite(deadline) ? [deadline] : [];
  });
  return deadlines.length ? Math.min(2147483647, Math.max(1, Math.min(...deadlines) - now + 1)) : undefined;
}

/** No activity/time heuristic is evidence of a reply or a blocked question. */
export function projectWorkerEvidence(worker: OwnedWorkerRun, owner: WorkerOwner, value: unknown,
  requests: readonly unknown[] = [], replies: readonly unknown[] = [], now = Date.now()): WorkerEvidence {
  const unknown: WorkerEvidence = { state: 'unknown', answered: [], deliveries: [] };
  if (worker.sessionId !== owner.sessionId || !record(value) || value.runId !== worker.runId || !owned(value.sessionId, owner)) return unknown;
  const state = typeof value.state === 'string' && states.has(value.state) ? value.state : 'unknown';
  const result: WorkerEvidence = { state, answered: [], deliveries: [], status: value };
  for (const request of list(record(value.steering) ? value.steering.recent : [])) {
    if (!nativeId(request.id)) continue;
    for (const target of list(request.targets)) if (Number.isInteger(target.index) && Number(target.index) >= 0 && typeof target.state === 'string' && deliveryStates.has(target.state))
      result.deliveries.push({ requestId: request.id, index: Number(target.index), state: target.state });
  }
  // The initial adapter names standalone children; multi-child controls remain native Fleet-owned.
  if (value.mode !== 'single') return result;
  for (const raw of requests.slice(0, 32)) {
    if (!record(raw) || raw.type !== 'subagent.supervisor.request' || !nativeId(raw.id) || raw.runId !== worker.runId
      || raw.agent !== worker.agent || raw.childIndex !== 0 || !owned(raw.orchestratorSessionId, owner)) continue;
    const reply = replies.some(item => record(item) && item.requestId === raw.id && item.runId === worker.runId && item.agent === worker.agent && item.childIndex === 0);
    if (reply) { if (!result.answered.includes(raw.id)) result.answered.push(raw.id); continue; }
    if (state !== 'running' || raw.present !== true || raw.expectsReply !== true || !['need_decision', 'interview_request'].includes(String(raw.reason))
      || typeof raw.expiresAt !== 'number' || !Number.isFinite(raw.expiresAt) || raw.expiresAt <= now || typeof raw.createdAt !== 'number' || !Number.isFinite(raw.createdAt) || raw.createdAt < 0 || raw.createdAt > now) continue;
    result.wait = 'owner'; result.deadline = Math.min(result.deadline ?? Infinity, raw.expiresAt);
  }
  return result;
}

/** Fixed native artifacts only; reject symlinks and bound reads on the opened descriptor. */
export async function readExactArtifact(file: string, root: string, signal?: AbortSignal, maxBytes = 2 * 1024 * 1024): Promise<string> {
  if (signal?.aborted || !isAbsolute(root) || !isAbsolute(file) || resolve(root) !== root || resolve(file) !== file || /[\x00-\x1f\x7f]/.test(file + root)) throw new Error('Unsafe artifact path');
  const child = relative(root, file);
  if (!child || child.startsWith('..') || isAbsolute(child) || await realpath(root) !== root || await realpath(file) !== file) throw new Error('Artifact outside canonical owned root');
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw new Error('Artifact is not a bounded regular file');
    const bytes = Buffer.alloc(stat.size); let length = 0;
    while (length < bytes.length) {
      if (signal?.aborted) throw new Error('Artifact read cancelled');
      const read = await handle.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    return bytes.subarray(0, length).toString('utf8');
  } finally { await handle.close(); }
}
async function json(file: string, root: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  try {
    const data: unknown = JSON.parse(await readExactArtifact(file, root, signal));
    if (!record(data)) throw new Error('Invalid native artifact');
    return data;
  } catch { throw new Error('Unreadable native artifact: ' + file); }
}
export interface EvidenceOptions {
  signal?: AbortSignal;
  supervisorDirectory?: (runId: string, agent: string, index: number) => string;
  requests?: readonly unknown[];
  replies?: readonly unknown[];
  now?: number;
}
export async function readWorkerEvidence(worker: OwnedWorkerRun, owner: WorkerOwner, options: EvidenceOptions = {}): Promise<WorkerEvidence> {
  try {
    if (!worker.asyncDir || worker.sessionId !== owner.sessionId) throw new Error('No owned native artifact directory');
    const status = await json(join(worker.asyncDir, 'status.json'), worker.asyncDir, options.signal);
    if (status.runId !== worker.runId || !owned(status.sessionId, owner)) throw new Error('Native artifact ownership mismatch');
    const requests: unknown[] = [...(options.requests ?? []).slice(0, 32)];
    const replies: unknown[] = [...(options.replies ?? []).slice(0, 32)];
    if (status.mode === 'single' && options.supervisorDirectory) {
      const root = options.supervisorDirectory(worker.runId, worker.agent, 0);
      try {
        const directory = await opendir(join(root, 'requests')); let count = 0;
        for await (const entry of directory) {
          if (++count > 32 || options.signal?.aborted) break;
          if (!entry.isFile() || !/^[A-Za-z0-9._-]+\.json$/.test(entry.name)) continue;
          try {
            const request = await json(join(root, 'requests', entry.name), root, options.signal);
            if (entry.name === request.id + '.json') requests.unshift({ ...request, present: true });
          } catch { /* A withdrawn/invalid request is not proof of waiting. */ }
        }
      } catch { /* No mailbox evidence is not evidence of an owner wait. */ }
      for (const request of requests.slice(0, 32)) {
        if (!record(request) || !nativeId(request.id) || request.runId !== worker.runId || request.agent !== worker.agent || request.childIndex !== 0) continue;
        try {
          const reply = await json(join(root, 'replies', request.id + '.json'), root, options.signal);
          if (reply.type === 'subagent.supervisor.reply' && reply.requestId === request.id)
            replies.push({ requestId: request.id, runId: worker.runId, agent: worker.agent, childIndex: 0 });
        } catch { /* Missing reply remains unanswered. */ }
      }
    }
    return projectWorkerEvidence(worker, owner, status, requests, replies, options.now);
  } catch (error) { return { state: 'unknown', answered: [], deliveries: [], error: String(error) }; }
}

export interface WorkerArtifact {
  runId: string; sessionId: string; path: string; root: string;
}
export interface WorkerEvidenceAlias extends WorkerArtifact {
  label: string; kind: 'report' | 'transcript' | 'metadata';
}
export class WorkerEvidenceAliases {
  private entries = new Map<string, WorkerEvidenceAlias>();
  constructor(private owner: WorkerOwner, saved: readonly unknown[] = []) {
    for (const raw of saved.slice(0, 128)) {
      if (!record(raw) || typeof raw.label !== 'string' || typeof raw.runId !== 'string' || typeof raw.sessionId !== 'string' || typeof raw.path !== 'string' || typeof raw.root !== 'string') continue;
      const match = /^([A-Za-z][A-Za-z0-9_-]{0,31})\/(report|transcript|metadata)#([1-9][0-9]{0,3})$/.exec(raw.label);
      if (!match || this.entries.has(raw.label) || !nativeId(raw.runId)) continue;
      try {
        const kind = match[2] as WorkerEvidenceAlias['kind'];
        if ([...this.entries.values()].some(entry => entry.path === raw.path && entry.runId === raw.runId && entry.label.startsWith(match[1] + '/' + kind + '#'))) continue;
        const generated = this.add({ name: match[1], runId: raw.runId, sessionId: raw.sessionId, agent: 'unknown', source: 'branch' }, kind,
          { runId: raw.runId, sessionId: raw.sessionId, path: raw.path, root: raw.root });
        const alias = this.entries.get(generated)!;
        this.entries.delete(generated); this.entries.set(raw.label, { ...alias, label: raw.label });
      } catch { /* Invalid persisted references never acquire an alias. */ }
    }
  }
  add(worker: OwnedWorkerRun & { name: string }, kind: WorkerEvidenceAlias['kind'], artifact: WorkerArtifact): string {
    const child = relative(artifact.root, artifact.path);
    if (worker.sessionId !== this.owner.sessionId || artifact.sessionId !== this.owner.sessionId || artifact.runId !== worker.runId
      || !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(worker.name) || !['report', 'transcript', 'metadata'].includes(kind)
      || artifact.path.length > 4096 || artifact.root.length > 4096 || !isAbsolute(artifact.path) || !isAbsolute(artifact.root) || resolve(artifact.path) !== artifact.path || resolve(artifact.root) !== artifact.root
      || /[\x00-\x1f\x7f]/.test(artifact.path + artifact.root) || !child || child.startsWith('..') || isAbsolute(child)) throw new Error('Unproven native artifact reference');
    const prefix = `${worker.name}/${kind}#`;
    const previous = [...this.entries.values()].find(entry => entry.label.startsWith(prefix) && entry.runId === worker.runId && entry.path === artifact.path);
    if (previous) return previous.label;
    if (this.entries.size >= 128) throw new Error('Evidence alias limit reached');
    const label = prefix + (Math.max(0, ...[...this.entries.keys()].filter(label => label.startsWith(prefix)).map(label => Number(label.slice(prefix.length)))) + 1);
    this.entries.set(label, { ...artifact, label, kind }); return label;
  }
  list(): WorkerEvidenceAlias[] { return structuredClone([...this.entries.values()]); }
  async read(label: string, owner: WorkerOwner, signal?: AbortSignal): Promise<string> {
    const entry = this.entries.get(label);
    if (!entry || owner.sessionId !== this.owner.sessionId || owner.sessionFile !== this.owner.sessionFile) throw new Error('Unknown or stale evidence alias');
    return readExactArtifact(entry.path, entry.root, signal);
  }
}
export function safeWorkerText(value: unknown, limit = 512): string {
  const text = (typeof value === 'string' ? value : '').slice(0, 8192)
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return text.length > limit ? text.slice(0, Math.max(0, limit - 1)) + '…' : text;
}
export function formatWorkerHandoff(worker: OwnedWorkerRun & { name: string }, evidence: WorkerEvidence, aliases: readonly WorkerEvidenceAlias[]): string {
  const step = list(evidence.status?.steps)[0];
  const fields = record(step?.structuredOutput) ? step.structuredOutput : {};
  const field = (value: unknown) => safeWorkerText(Array.isArray(value) ? value.slice(0, 8).filter(item => typeof item === 'string').join('; ') : value) || 'not reported';
  const references = aliases.filter(alias => alias.runId === worker.runId && alias.sessionId === worker.sessionId).slice(0, 3);
  return [
    `${safeWorkerText(worker.name, 32)} · ${safeWorkerText(evidence.state, 32)}`,
    `Changed: ${field(fields.changed)}`,
    `Learned / caveats: ${field(fields.learned)}${evidence.status?.error ? `; ${field(evidence.status.error)}` : ''}`,
    `Decided / rejected: ${field(fields.decidedRejected)}`,
    `Open / unchecked: ${field(fields.open)}`,
    `Where: native run ${safeWorkerText(worker.runId, 160)}`,
    ...references.map(alias => `${safeWorkerText(alias.label, 80)} → ${safeWorkerText(alias.path, 512)}`),
    'A delivery receipt is not an answer or proof of compliance.',
  ].join('\n');
}
