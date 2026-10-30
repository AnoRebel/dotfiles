import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer, request, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { truncateToWidth } from '@earendil-works/pi-tui';
const exec = promisify(execFile);
const RULE = '='.repeat(50), SEND = '/__pi-feedback/send';

export async function createReviewIndex(cwd: string): Promise<{ env: NodeJS.ProcessEnv; dispose(): Promise<void> }> {
  const inside = await exec('git', ['rev-parse', '--is-inside-work-tree'], { cwd });
  if (inside.stdout.trim() !== 'true') throw new Error('A local Git working tree is required');
  const { stdout } = await exec('git', ['rev-parse', '--path-format=absolute', '--git-path', 'index'], { cwd });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-feedback-index-'));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
  const dispose = () => fs.rm(dir, { recursive: true, force: true });
  try {
    try { await fs.copyFile(stdout.trim(), env.GIT_INDEX_FILE); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await exec('git', ['read-tree', '--empty'], { cwd, env });
    }
    return { env, dispose };
  } catch (error) { await dispose(); throw error; }
}

// Small loopback proxy follows pi-feedback's MIT-licensed protocol; it owns every socket and startup error.
export function startReviewProxy(target: URL, onSend: () => void): Promise<Server> {
  if (!['127.0.0.1', 'localhost'].includes(target.hostname)) return Promise.reject(new Error('Review target must be loopback'));
  const button = `<script>(()=>{const b=document.createElement('button');b.textContent='Send to Pi';Object.assign(b.style,{position:'fixed',right:'24px',bottom:'24px',zIndex:2147483647,padding:'10px 18px',background:'#238636',color:'white',border:'0',borderRadius:'8px',cursor:'pointer'});b.onclick=async()=>{b.disabled=true;const r=await fetch('${SEND}',{method:'POST',headers:{'x-pi-feedback':'send'}}).catch(()=>null);b.textContent=r?.ok?'Sent to Pi':'Could not send';b.disabled=!!r?.ok};document.body.appendChild(b)})();</script>`;
  const server = createServer((req, res) => {
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '') || (req.headers.origin !== undefined && req.headers.origin !== `http://${req.headers.host}`)) { res.writeHead(403).end(); return; }
    if (req.method === 'POST' && req.url === SEND) {
      if (req.headers['x-pi-feedback'] !== 'send') { res.writeHead(403).end(); return; }
      res.writeHead(204).end(); onSend(); return;
    }
    const headers = { ...req.headers, host: target.host }; delete headers['accept-encoding'];
    const upstream = request({ hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers }, up => {
      up.on('error', () => res.destroy());
      if (!String(up.headers['content-type']).startsWith('text/html')) { res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res); return; }
      let html = '';
      up.setEncoding('utf8'); up.on('data', data => { html += data; });
      up.on('end', () => {
        const { 'content-length': _length, ...rest } = up.headers;
        res.writeHead(up.statusCode ?? 200, rest).end(html.includes('</body>') ? html.replace('</body>', `${button}</body>`) : html + button);
      });
    });
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502).end(); else res.destroy(); });
    req.on('aborted', () => upstream.destroy()); res.on('close', () => upstream.destroy()); req.pipe(upstream);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(server); });
  });
}

export function reviewComments(output: string): string {
  const start = output.indexOf('Comments from review session:');
  if (start < 0) return '';
  const first = output.indexOf(RULE, start), last = output.lastIndexOf(RULE);
  return first >= 0 && last > first ? output.slice(first + RULE.length, last).trim() : '';
}
// shortcut: remote mode is its latest branch notice; refresh with a normal prompt after /remote stop until upstream exposes a live mode query.
function isRemote(ctx: ExtensionContext): boolean {
  const notices = ctx.sessionManager.buildContextEntries().filter(entry => entry.type === 'custom_message' && entry.customType === 'remote-workspace-state');
  const last = notices.at(-1);
  if (!last || !('details' in last)) return false;
  const key = (last.details as { key?: unknown } | undefined)?.key;
  return typeof key !== 'string' || !key.endsWith(':local:false');
}
export default function feedback(pi: ExtensionAPI): void {
  let lifetime = new AbortController(), active = true, opening = false, chosen: string | undefined;
  let review: { child: ChildProcess; proxy?: Server; send: boolean; discard: boolean; ctx: ExtensionContext; session: string; leaf: string | null; stop(): void } | undefined;
  const stopProxy = (server?: Server) => { server?.closeAllConnections(); server?.close(); };
  const reset = () => {
    active = false; lifetime.abort();
    if (review) { review.discard = true; stopProxy(review.proxy); review.stop(); }
    chosen = undefined;
  };
  const blocked = () => { const q = { active: false }; pi.events.emit('local-permissions:prompt-state', q); return q.active; };
  pi.on('session_shutdown', async () => reset());
  pi.on('session_tree', async () => { reset(); lifetime = new AbortController(); active = true; });
  pi.on('session_start', async () => { reset(); lifetime = new AbortController(); active = true; });
  pi.registerCommand('feedback', {
    description: 'Review local Git changes in a browser using an isolated index: /feedback [base]; repeat to send comments',
    handler: async (args, ctx) => {
      if (review) { review.send = !review.discard; review.stop(); return; }
      if (opening) return ctx.ui.notify('Feedback review is still opening.', 'info');
      if (ctx.mode !== 'tui' || !ctx.hasUI || !active) return ctx.ui.notify('/feedback requires an active local terminal.', 'warning');
      if (blocked()) return ctx.ui.notify('Finish the active approval or question before opening feedback.', 'info');
      if (isRemote(ctx)) return ctx.ui.notify('/feedback is local-only. Use /remote stop before selecting a local repository.', 'warning');
      const signal = lifetime.signal;
      const git = async (cwd: string, ...params: string[]) => {
        const r = await pi.exec('git', params, { cwd, signal }); return r.code === 0 ? r.stdout.trim() : '';
      };
      opening = true;
      let index: Awaited<ReturnType<typeof createReviewIndex>> | undefined;
      try {
        let cwd = chosen ?? ctx.cwd;
        if (await git(cwd, 'rev-parse', '--is-inside-work-tree') !== 'true') {
          if (blocked() || signal.aborted) return;
          const lease = `feedback-directory:${randomUUID()}`;
          pi.events.emit('local-permissions:ui-lease', { id: lease, active: true });
          let directory: string | undefined;
          try { directory = await ctx.ui.input('Local Git repository directory', cwd, { signal }); }
          finally { pi.events.emit('local-permissions:ui-lease', { id: lease, active: false }); }
          if (!directory?.trim() || signal.aborted) return;
          cwd = path.resolve(ctx.cwd, directory.trim().replace(/^~(?=\/|$)/, os.homedir()));
          if (await git(cwd, 'rev-parse', '--is-inside-work-tree') !== 'true') throw new Error('The selected directory is not a Git working tree');
        }
        let base = args.trim();
        if (!base) {
          const head = (await git(cwd, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')).replace(/^origin\//, '');
          const branch = await git(cwd, 'branch', '--show-current');
          for (const candidate of head ? [head] : ['main', 'master']) {
            if (candidate === branch) continue;
            for (const ref of [candidate, `origin/${candidate}`]) if (await git(cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`)) { base = ref; break; }
            if (base) break;
          }
        }
        const commit = base ? await git(cwd, 'rev-parse', '--verify', '--end-of-options', `${base}^{commit}`) : '';
        if (base && !/^[a-f0-9]{40,64}$/.test(commit)) throw new Error('The comparison base must resolve to a Git commit');
        index = await createReviewIndex(cwd);
        if (signal.aborted || blocked() || isRemote(ctx)) { await index.dispose(); return; }
        const require = createRequire(new URL('../../npm/node_modules/pi-feedback/package.json', import.meta.url));
        const manifestPath = require.resolve('difit/package.json');
        const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
        const bin = path.resolve(path.dirname(manifestPath), typeof manifest.bin === 'string' ? manifest.bin : manifest.bin.difit);
        if (signal.aborted) { await index.dispose(); return; }
        const child = spawn(process.execPath, [bin, '.', ...(commit ? [commit, '--merge-base'] : []), '--include-untracked', '--keep-alive', '--clean', '--no-open', '--host', '127.0.0.1'], { cwd, env: index.env, stdio: ['ignore', 'pipe', 'pipe'] });
        chosen = cwd;
        const owner = { child, send: false, discard: false, ctx, session: ctx.sessionManager.getSessionId(), leaf: ctx.sessionManager.getLeafId(), proxy: undefined as Server | undefined,
          stop() { child.kill('SIGINT'); if (!killTimer) { killTimer = setTimeout(() => child.kill('SIGKILL'), 3000); killTimer.unref(); } } };
        let killTimer: ReturnType<typeof setTimeout> | undefined;
        review = owner;
        const snapshot = index;
        let output = '', clipped = false, shown = false, closed = false;
        const sameBranch = () => owner.leaf === null || ctx.sessionManager.getLeafId() === owner.leaf || ctx.sessionManager.getBranch().some(entry => entry.id === owner.leaf);
        const ownsSession = () => !signal.aborted && !owner.discard && active && ctx.sessionManager.getSessionId() === owner.session && sameBranch() && !isRemote(ctx);
        const current = () => !closed && ownsSession();
        const done = async (error?: Error) => {
          if (closed) return;
          const deliver = current() && owner.send;
          closed = true; clearTimeout(killTimer); stopProxy(owner.proxy);
          await snapshot.dispose();
          if (review === owner) { review = undefined; ctx.ui.setWidget('feedback', undefined); }
          if (!deliver || !ownsSession()) return;
          const comments = reviewComments(output);
          if (!clipped && comments) pi.sendUserMessage(`Repository: ${JSON.stringify(cwd)}\nFeedback on changes${base ? ` against ${base}` : ''}:\n\n${comments}`, { deliverAs: 'followUp' });
          else ctx.ui.notify(error ? `Feedback stopped: ${error.message}` : clipped || /comment/i.test(output) ? 'Could not safely read feedback; use Copy All Prompt in the browser.' : 'No feedback sent: no comments were found.', 'info');
        };
        const append = (data: Buffer) => {
          output += data.toString();
          if (output.length > 1_048_576) { clipped = true; output = output.slice(-1_048_576); }
          const url = output.match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+/)?.[0];
          if (!shown && url && current()) {
            shown = true;
            void startReviewProxy(new URL(url), () => { if (current()) { owner.send = true; owner.stop(); } }).then(server => {
              if (!current()) { stopProxy(server); return; }
              owner.proxy = server;
              const address = server.address(); if (!address || typeof address === 'string') { owner.stop(); return; }
              const page = `http://127.0.0.1:${address.port}`;
              ctx.ui.setWidget('feedback', (_tui, theme) => ({ invalidate() {}, render: width => [truncateToWidth(theme.fg('dim', `Feedback · ${cwd} · ${page} · Send to Pi or /feedback`), width)] }));
              void pi.exec(process.platform === 'darwin' ? 'open' : 'xdg-open', [page]).catch(() => { if (current()) ctx.ui.notify(`Open feedback in your browser: ${page}`, 'info'); });
            }).catch(error => { if (current()) ctx.ui.notify(`Feedback proxy failed: ${String(error)}`, 'error'); owner.stop(); });
          }
          if (/No differences found/.test(output)) { if (current()) ctx.ui.notify('Nothing to review in the selected repository.', 'info'); owner.stop(); }
        };
        child.stdout?.on('data', append); child.stderr?.on('data', append);
        child.once('error', error => { if (current()) ctx.ui.notify(`Feedback could not start: ${error.message}`, 'error'); void done(error).catch(() => {}); });
        child.once('close', code => { if (current() && !owner.send && code !== 0) ctx.ui.notify(`Feedback process stopped (exit ${code}); no comments sent.`, 'warning'); void done().catch(error => ctx.ui.notify(`Feedback cleanup failed: ${String(error)}`, 'warning')); });
      } catch (error) {
        await index?.dispose();
        if (!signal.aborted) ctx.ui.notify(`Feedback: ${error instanceof Error ? error.message : String(error)}`, 'error');
      } finally { opening = false; }
    },
  });
}
