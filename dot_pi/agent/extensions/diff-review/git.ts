import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const LIMIT = 96 * 1024;
const safeText = (text: string) => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').replaceAll('\t', '    ');

export async function readWorkingDiff(cwd: string, signal?: AbortSignal): Promise<string> {
  const run = async (args: string[]) => {
    try {
      const { stdout } = await exec('git', ['--no-pager', '-c', 'core.fsmonitor=false', ...args], {
        cwd, signal, timeout: 10000, maxBuffer: LIMIT, encoding: 'utf8',
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      });
      return safeText(stdout);
    } catch (error: any) {
      if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        return safeText(String(error.stdout ?? '').slice(0, LIMIT)) + '\n[Diff truncated: output limit reached]';
      }
      throw new Error(safeText(error.stderr?.trim() || error.message));
    }
  };
  const [unstaged, staged, status] = await Promise.all([
    run(['diff', '--no-color', '--no-ext-diff', '--no-textconv']),
    run(['diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv']),
    run(['status', '--short', '--untracked-files=normal']),
  ]);
  const untracked = status.split('\n').filter(line => line.startsWith('?? ')).map(line => line.slice(3));
  if (status.includes('[Diff truncated:')) untracked.push('[Untracked path list truncated]');
  const text = [
    `Unstaged changes\n${unstaged.trimEnd() || 'No changes'}`,
    `Staged changes\n${staged.trimEnd() || 'No changes'}`,
    `Untracked paths (contents not read)\n${untracked.join('\n') || 'None'}`,
  ].join('\n\n');
  return text.length > LIMIT * 2 ? text.slice(0, LIMIT * 2) + '\n[Diff truncated: total output limit reached]' : text;
}
