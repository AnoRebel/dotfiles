import { test, expect } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { agentDir, loadLocal, sdk } from './preload.ts';
const exec = promisify(execFile);
async function deadline<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(Error('Feedback did not reach expected lifecycle state')), 12000); })]); }
  finally { clearTimeout(timer); }
}

test('Pringled feedback proxy stays on loopback, rejects foreign hosts and requires explicit send header', async () => {
  const { startReviewProxy, reviewComments }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const upstream = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<body>review</body>'));
  await new Promise<void>(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const address = upstream.address() as any; let sends = 0;
  const proxy = await startReviewProxy(new URL(`http://127.0.0.1:${address.port}`), () => { sends++; });
  const url = `http://127.0.0.1:${proxy.address().port}`;
  try {
    expect(proxy.address().address).toBe('127.0.0.1');
    expect(await (await fetch(url)).text()).toContain('Send to Pi');
    expect((await fetch(url, { headers: { host: 'attacker.invalid:1234' } })).status).toBe(403);
    expect((await fetch(url + '/__pi-feedback/send', { method: 'POST' })).status).toBe(403); expect(sends).toBe(0);
    expect((await fetch(url + '/__pi-feedback/send', { method: 'POST', headers: { origin: 'https://attacker.invalid', 'x-pi-feedback': 'send' } })).status).toBe(403); expect(sends).toBe(0);
    expect((await fetch(url + '/__pi-feedback/send', { method: 'POST', headers: { 'x-pi-feedback': 'send' } })).status).toBe(204); expect(sends).toBe(1);
    expect(reviewComments(`noise\nComments from review session:\n${'='.repeat(50)}\na.ts:L1\nuse this\n${'='.repeat(50)}\n`)).toBe('a.ts:L1\nuse this');
    await expect(startReviewProxy(new URL('https://example.com'), () => {})).rejects.toThrow('loopback');
  } finally { proxy.closeAllConnections(); proxy.close(); upstream.closeAllConnections(); upstream.close(); }
});

test('Pringled feedback real difit sends comments only to its owning session and never resets real staging', async () => {
  const { default: feedback }: any = await loadLocal.import(`${agentDir}/extensions/pringled/feedback.ts`);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pringled-difit-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const handlers = new Map<string, Function[]>(), commands = new Map<string, any>(), delivered: string[] = [], notices: string[] = [];
  let opened!: (url: string) => void, closed!: () => void, leaf = 'a';
  const pi: any = { events: sdk.createEventBus(), on: (n: string, f: Function) => handlers.set(n, [...handlers.get(n) ?? [], f]),
    registerCommand: (n: string, command: any) => commands.set(n, command),
    sendUserMessage: (text: string) => delivered.push(text),
    exec: async (bin: string, args: string[], options: any) => {
      if (bin !== 'git') { expect(['xdg-open', 'open']).toContain(bin); return { code: 0, stdout: '', stderr: '' }; } // Never open a browser.
      try { const result = await exec(bin, args, { cwd: options.cwd }); return { code: 0, ...result }; }
      catch (error: any) { return { code: error.code, stdout: '', stderr: error.stderr }; }
    } };
  const ctx: any = { cwd: dir, hasUI: true, mode: 'tui', sessionManager: { getSessionId: () => 's', getLeafId: () => leaf, getBranch: () => leaf === 'b' ? [{ id: 'a' }, { id: 'b' }] : [], buildContextEntries: () => [] },
    ui: { notify: (text: string) => notices.push(text), setWidget: (_key: string, factory: any) => {
      if (!factory) { closed?.(); return; }
      const rows = factory({}, { fg: (_c: string, text: string) => text }).render(1000).join('\n');
      const url = rows.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]; if (url) opened(url);
    } } };
  const emit = async (name: string) => { for (const f of handlers.get(name) ?? []) await f({}, ctx); };
  feedback(pi);
  try {
    git('init', '-qb', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    await fs.writeFile(path.join(dir, 'base.txt'), 'base\n'); git('add', '.'); git('commit', '-qm', 'base');
    await fs.writeFile(path.join(dir, 'new.txt'), 'new\n');
    await emit('session_start');
    const open = async () => {
      const ready = new Promise<string>(resolve => { opened = resolve; });
      await commands.get('feedback').handler('', ctx);
      return deadline(ready);
    };
    const first = await open();
    const response = await fetch(first + '/api/comments', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ comments: [{ id: 'c1', file: 'new.txt', line: 1, body: 'Please keep this comment', timestamp: new Date().toISOString() }] }) });
    expect(response.status).toBe(200);
    git('add', '--', 'new.txt'); const index = await fs.readFile(path.join(dir, '.git/index'));
    leaf = 'b'; // Ordinary assistant/tool progress appends to the same branch while the browser is open.
    let finished = new Promise<void>(resolve => { closed = resolve; });
    await fetch(first + '/__pi-feedback/send', { method: 'POST', headers: { 'x-pi-feedback': 'send' } });
    await deadline(finished);
    // Cleanup precedes delivery; use a microtask checkpoint for its async filesystem completion.
    for (let i=0; i<10 && delivered.length === 0; i++) await new Promise(resolve => setImmediate(resolve));
    expect(delivered).toHaveLength(1); expect(delivered[0]).toContain('Please keep this comment'); expect(delivered[0]).toContain(dir);
    expect(await fs.readFile(path.join(dir, '.git/index'))).toEqual(index);
    const second = await open();
    await fetch(second + '/api/comments', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ comments: [{ id: 'c2', file: 'new.txt', line: 1, body: 'STALE', timestamp: new Date().toISOString() }] }) });
    finished = new Promise<void>(resolve => { closed = resolve; }); leaf = 'other'; await emit('session_tree'); await deadline(finished);
    expect(delivered).toHaveLength(1); expect(git('diff', '--cached', '--name-only')).toBe('new.txt');
  } catch (error) { throw new Error(`${String(error)}\nNotifications: ${notices.join('\n')}`); }
  finally { await emit('session_shutdown'); await fs.rm(dir, { recursive: true, force: true }); }
}, 30000);
