import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentDir, loadLocal } from '../../tests/preload.ts';
const api = await import('./evidence.ts');
const owner = { sessionId: 'parent', sessionFile: '/tmp/parent.jsonl' };
const worker = { name: 'Ada', runId: 'run-a', agent: 'worker', sessionId: 'parent', source: 'branch' as const };
const feature = api as any;

test('native evidence aliases preserve canonical identity and cannot collide or accept arbitrary paths', async () => {
  expect(feature.WorkerEvidenceAliases).toBeFunction();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-results-'));
  try {
    const report = path.join(dir, 'report.md'); fs.writeFileSync(report, 'Full native report');
    const aliases = new feature.WorkerEvidenceAliases(owner);
    const evidence = { runId: 'run-a', sessionId: 'parent', path: report, root: dir };
    expect(aliases.add(worker, 'report', evidence)).toBe('Ada/report#1');
    expect(aliases.add(worker, 'report', evidence)).toBe('Ada/report#1');
    expect(aliases.list()).toHaveLength(1);
    expect(aliases.list()[0]).toMatchObject({ label: 'Ada/report#1', runId: 'run-a', path: report, sessionId: 'parent' });
    expect(await aliases.read('Ada/report#1', owner)).toBe('Full native report');
    expect(() => aliases.add(worker, 'report', { ...evidence, runId: 'foreign' })).toThrow();
    expect(() => aliases.add(worker, 'report', { ...evidence, path: path.join(dir, '..', 'outside') })).toThrow();
    await expect(aliases.read(report, owner)).rejects.toThrow();
    await expect(aliases.read('Ada/report#1', { ...owner, sessionId: 'foreign' })).rejects.toThrow();
    const second = path.join(dir, 'report2.md'); fs.writeFileSync(second, 'Next report');
    expect(aliases.add(worker, 'report', { ...evidence, path: second })).toBe('Ada/report#2');
    const restored = new feature.WorkerEvidenceAliases(owner, aliases.list());
    expect(await restored.read('Ada/report#1', owner)).toBe('Full native report');
    expect(restored.add({ ...worker, runId: 'run-b' }, 'report', { ...evidence, runId: 'run-b', path: path.join(dir, 'next-run.md') })).toBe('Ada/report#3');
    expect(restored.list()[0].runId).toBe('run-a');
    fs.unlinkSync(report); fs.symlinkSync(second, report);
    await expect(aliases.read('Ada/report#1', owner)).rejects.toThrow();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('full reports stay explicit and bounded; directories and unsafe paths fail closed', async () => {
  expect(feature.WorkerEvidenceAliases).toBeFunction();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-report-bounds-'));
  try {
    const aliases = new feature.WorkerEvidenceAliases(owner);
    const file = path.join(dir, 'huge.md'); fs.writeFileSync(file, 'x'.repeat(2 * 1024 * 1024 + 1));
    aliases.add(worker, 'report', { runId: worker.runId, sessionId: owner.sessionId, path: file, root: dir });
    await expect(aliases.read('Ada/report#1', owner)).rejects.toThrow('bounded');
    expect(() => aliases.add(worker, 'report', { runId: worker.runId, sessionId: owner.sessionId, path: '/etc/passwd', root: dir })).toThrow();
    expect(() => aliases.add(worker, 'report', { runId: worker.runId, sessionId: owner.sessionId, path: file + '\u001b', root: dir })).toThrow();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('concise handoffs retain failure and every structured field without inventing facts', () => {
  expect(feature.formatWorkerHandoff).toBeFunction();
  const fields = { changed: ['Fixed parser'], learned: ['Unicode matters'], decidedRejected: ['Rejected regex parsing'], open: ['Live child not checked'] };
  const result = feature.formatWorkerHandoff(worker, { state: 'failed', answered: [], deliveries: [], status: { error: 'Compiler failed', steps: [{ structuredOutput: fields }] } }, []);
  for (const value of ['failed', 'Compiler failed', 'Fixed parser', 'Unicode matters', 'Rejected regex parsing', 'Live child not checked', 'Where', 'run-a']) expect(result).toContain(value);
  const unknown = feature.formatWorkerHandoff(worker, { state: 'unknown', answered: [], deliveries: [] }, []);
  expect(unknown).toContain('not reported'); expect(unknown).not.toContain('success');
  for (const state of ['partial', 'stopped']) expect(feature.formatWorkerHandoff(worker, { state, answered: [], deliveries: [] }, [])).toContain(state);
  const unsafe = feature.formatWorkerHandoff(worker, { state: 'failed', answered: [], deliveries: [], status: { error: '\u001b[31m' + 'x'.repeat(10000) } }, []);
  expect(unsafe).not.toContain('\u001b'); expect(unsafe.length).toBeLessThan(5000); expect(unsafe).toContain('…');
});

test('installed native file-only settlement preserves missing-output failures', async () => {
  const native: any = await loadLocal.import(path.join(agentDir, 'npm/node_modules/pi-subagents/src/runs/shared/single-output.js'));
  expect(native.validateFileOnlyOutputMode('file-only', undefined, 'fixture')).toBeString();
  expect(native.isSettlementFatalOutputError({ fullOutput: 'not a saved artifact', saveError: 'write failed' }, 'file-only')).toBe(true);
  expect(native.isSettlementFatalOutputError({ fullOutput: 'report', savedPath: '/tmp/native-report.md' }, 'file-only')).toBe(false);
  const result = native.finalizeSingleOutput({ fullOutput: 'report', outputPath: '/tmp/native-report.md', outputMode: 'file-only', exitCode: 0, saveError: 'write failed' });
  expect(result.displayOutput).toContain('write failed');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-claim-'));
  try {
    const conflict = native.resolveSingleOutput(path.join(dir, 'report.md'), 'report', undefined, path.join(dir, 'wrong-claim'));
    expect(conflict.fatalError).toBe(true);
    expect(native.isSettlementFatalOutputError(conflict, 'file-only')).toBe(true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
