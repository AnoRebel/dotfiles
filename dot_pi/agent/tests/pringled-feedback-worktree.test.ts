import { test, expect } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { agentDir, loadLocal } from './preload.ts';

test('Pringled feedback isolates the correct index in a linked Git worktree', async () => {
  const { createReviewIndex }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pringled-worktree-'));
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  try {
    const repo = path.join(dir, 'repo'), work = path.join(dir, 'work'); await fs.mkdir(repo);
    git(repo, 'init', '-q'); git(repo,'config','user.name','Test'); git(repo,'config','user.email','test@example.invalid');
    await fs.writeFile(path.join(repo,'tracked'), 'base'); git(repo,'add','.'); git(repo,'commit','-qm','base');
    git(repo,'worktree','add','-qb','review-test',work);
    const actual = git(work,'rev-parse','--path-format=absolute','--git-path','index');
    const before = await fs.readFile(actual); await fs.writeFile(path.join(work,'untracked'),'new');
    const index = await createReviewIndex(work);
    try {
      execFileSync('git',['add','--intent-to-add','--','untracked'],{cwd:work,env:index.env});
      expect(await fs.readFile(actual)).toEqual(before); expect(git(work,'ls-files')).toBe('tracked');
    } finally { await index.dispose(); }
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
