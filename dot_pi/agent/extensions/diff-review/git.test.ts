import { test, expect, afterEach } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readWorkingDiff, listWorkingChanges, readFileDiff } from './git.ts';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });
function repository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-diff-test-'));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'original\n');
  git('add', 'tracked.txt');
  git('commit', '-qm', 'initial');
  return { dir, git };
}

test('working-tree review separates staged and unstaged changes without exposing untracked contents', async () => {
  const { dir, git } = repository();
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'staged\n');
  git('add', 'tracked.txt');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'unstaged\n');
  fs.writeFileSync(path.join(dir, 'private.txt'), 'UNTRACKED_SECRET_MUST_NOT_BE_READ');
  const text = await readWorkingDiff(dir);
  expect(text).toContain('Staged changes');
  expect(text).toContain('+staged');
  expect(text).toContain('Unstaged changes');
  expect(text).toContain('+unstaged');
  expect(text).toContain('private.txt');
  expect(text).not.toContain('UNTRACKED_SECRET_MUST_NOT_BE_READ');
});

test('review disables external diff programs and strips terminal control bytes', async () => {
  const { dir, git } = repository();
  const marker = path.join(dir, 'external-ran');
  git('config', 'diff.external', `touch ${marker}`);
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'changed\u001b[31m\u0007\u009b31m\u009dtitle\n');
  const text = await readWorkingDiff(dir);
  expect(text).toContain('+changed');
  expect(text).not.toContain('\u001b');
  expect(text).not.toContain('\u0007');
  expect(text).not.toContain('\u009b');
  expect(text).not.toContain('\u009d');
  expect(fs.existsSync(marker)).toBe(false);
});

test('review bounds large diffs and reports truncation', async () => {
  const { dir } = repository();
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'large line\n'.repeat(30000));
  const text = await readWorkingDiff(dir);
  expect(text.length).toBeLessThan(210000);
  expect(text).toContain('truncated');
});

test('file list preserves literal paths and per-file detail does not include other changes', async () => {
  const { dir, git } = repository();
  const name = ':(glob) odd\tname.txt';
  fs.writeFileSync(path.join(dir, name), 'before\n');
  git('--literal-pathspecs', 'add', '--', name);
  git('commit', '-qm', 'literal path');
  fs.writeFileSync(path.join(dir, name), 'literal only\n');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'not selected\n');
  fs.writeFileSync(path.join(dir, 'private.txt'), 'UNTRACKED_SECRET');
  const review = await listWorkingChanges(dir);
  const file = review.files.find(file => file.path === name)!;
  expect(file).toMatchObject({ added: 1, removed: 1, unstaged: true });
  expect(review.files.find(file => file.path === 'private.txt')?.untracked).toBe(true);
  const detail = await readFileDiff(dir, file);
  expect(detail).toContain('+literal only');
  expect(detail).not.toContain('+not selected');
  expect(await readFileDiff(dir, review.files.find(file => file.path === 'private.txt')!)).not.toContain('UNTRACKED_SECRET');
});

test('review resolves whole-repository files when opened inside a subdirectory', async () => {
  const { dir, git } = repository();
  const nested = path.join(dir, 'nested');
  fs.mkdirSync(nested);
  git('config', 'diff.relative', 'true');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'root change\n');
  const review = await listWorkingChanges(nested);
  const file = review.files.find(file => file.path === 'tracked.txt')!;
  expect(file).toBeDefined();
  expect(await readFileDiff(nested, file)).toContain('+root change');
});

test('review reports clean repositories and rejects non-repositories', async () => {
  const { dir } = repository();
  expect(await readWorkingDiff(dir)).toContain('No changes');
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-no-repo-'));
  dirs.push(outside);
  await expect(readWorkingDiff(outside)).rejects.toThrow();
});
