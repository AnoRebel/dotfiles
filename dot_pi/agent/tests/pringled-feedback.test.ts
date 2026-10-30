import { test, expect } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { agentDir, loadLocal, sdk } from './preload.ts';
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('Pringled feedback isolates untracked intent-to-add and concurrent staging from the real index', async () => {
  const { createReviewIndex }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pringled-feedback-'));
  try {
    git(dir, 'init', '-q'); git(dir, 'config', 'user.name', 'Test'); git(dir, 'config', 'user.email', 'test@example.invalid');
    await fs.writeFile(path.join(dir, 'tracked.txt'), 'base\n'); git(dir,'add','.'); git(dir,'commit','-qm','base');
    await fs.writeFile(path.join(dir, 'new file.txt'), 'new\n');
    const original = await fs.readFile(path.join(dir, '.git/index'));
    const review = await createReviewIndex(dir);
    try {
      execFileSync('git', ['add', '--intent-to-add', '--', 'new file.txt'], { cwd: dir, env: review.env });
      expect(await fs.readFile(path.join(dir, '.git/index'))).toEqual(original);
      git(dir, 'add', '--', 'new file.txt'); const staged = await fs.readFile(path.join(dir, '.git/index'));
      await review.dispose(); expect(await fs.readFile(path.join(dir, '.git/index'))).toEqual(staged);
      expect(git(dir, 'diff', '--cached', '--name-only')).toBe('new file.txt');
    } finally { await review.dispose(); }
    await expect(fs.stat(review.env.GIT_INDEX_FILE)).rejects.toThrow();
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('Pringled feedback supports an unborn repository and rejects nonrepos without creating an index', async () => {
  const { createReviewIndex }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pringled-unborn-'));
  try {
    await expect(createReviewIndex(dir)).rejects.toThrow(); git(dir,'init','-q');
    const review = await createReviewIndex(dir);
    try { expect(execFileSync('git',['ls-files'],{cwd:dir,env:review.env,encoding:'utf8'})).toBe(''); }
    finally { await review.dispose(); }
    await expect(fs.stat(path.join(dir,'.git/index'))).rejects.toThrow();
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('Pringled feedback does not open a browser or choose a local cwd while remote or approval is active', async () => {
  const { default: feedback }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const commands = new Map<string,any>(), handlers = new Map<string,Function[]>(), events = sdk.createEventBus(); let active = true, remote = false;
  events.on('local-permissions:prompt-state', (q: any) => { q.active = active; });
  const notices: string[] = [];
  const pi: any = { events, on: (n:string,f:Function) => handlers.set(n,[...handlers.get(n)??[],f]), registerCommand:(n:string,v:any)=>commands.set(n,v),
    exec() { throw Error('No process while blocked'); }, sendUserMessage() { throw Error('No stale feedback'); } };
  feedback(pi);
  const ctx: any = { hasUI:true,mode:'tui',cwd:'/tmp',ui:{notify:(s:string)=>notices.push(s)},
    sessionManager:{buildContextEntries:()=>remote?[{type:'custom_message',customType:'remote-workspace-state',details:{key:'id:1:remote:true'}}]:[],getSessionId:()=> 's'} };
  for(const f of handlers.get('session_start')??[]) await f({},ctx);
  await commands.get('feedback').handler('',ctx); expect(notices.join(' ')).toMatch(/approval|question/i);
  active=false;remote=true;await commands.get('feedback').handler('',ctx);expect(notices.join(' ')).toMatch(/local|remote/i);
  for(const f of handlers.get('session_shutdown')??[]) await f({},ctx);
});
