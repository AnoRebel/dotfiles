import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const LIMIT = 96 * 1024;
export const displayText = (text: string) => text.replace(/\p{Cc}/gu, value => value === '\n' ? '\n' : value === '\t' ? '    ' : '');
const bounded = (text: string) => text.length > LIMIT * 2 ? `${text.slice(0, LIMIT * 2)}\n[Diff truncated: total output limit reached]` : text;
const diffArgs = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-relative'];

async function runGit(cwd: string, args: string[], signal?: AbortSignal) {
  try {
    const { stdout } = await exec('git', ['--no-pager', '--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
      cwd, signal, timeout: 10000, maxBuffer: LIMIT, encoding: 'utf8',
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    });
    return { output: stdout, truncated: false };
  } catch (error: any) {
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return { output: String(error.stdout ?? '').slice(0, LIMIT), truncated: true };
    throw new Error(displayText(error.stderr?.trim() || error.message));
  }
}
const shown = (result: { output: string; truncated: boolean }) => displayText(result.output) + (result.truncated ? '\n[Diff truncated: output limit reached]' : '');

export interface FileChange {
  path: string;
  added: number;
  removed: number;
  binary: boolean;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

async function repositoryRoot(cwd: string, signal?: AbortSignal): Promise<string> {
  const result = await runGit(cwd, ['rev-parse', '--show-toplevel'], signal);
  return result.output.replace(/\r?\n$/, '');
}

export async function listWorkingChanges(cwd: string, signal?: AbortSignal): Promise<{ files: FileChange[]; truncated: boolean }> {
  const root = await repositoryRoot(cwd, signal);
  const [unstaged, staged, status] = await Promise.all([
    runGit(root, ['diff', ...diffArgs, '--numstat', '-z'], signal),
    runGit(root, ['diff', '--cached', ...diffArgs, '--numstat', '-z'], signal),
    runGit(root, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=normal'], signal),
  ]);
  const files = new Map<string, FileChange>();
  const file = (name: string) => {
    if (!files.has(name)) files.set(name, { path: name, added: 0, removed: 0, binary: false, staged: false, unstaged: false, untracked: false });
    return files.get(name)!;
  };
  for (const [result, kind] of [[unstaged, 'unstaged'], [staged, 'staged']] as const) {
    // Ignore incomplete trailing records when Git output hits the byte limit.
    for (const record of result.output.split('\0').slice(0, -1)) {
      const first = record.indexOf('\t'), second = record.indexOf('\t', first + 1);
      if (first < 0 || second < 0) continue;
      const added = record.slice(0, first), removed = record.slice(first + 1, second);
      const change = file(record.slice(second + 1));
      change[kind] = true;
      change.binary ||= added === '-' || removed === '-';
      change.added += Number(added) || 0;
      change.removed += Number(removed) || 0;
    }
  }
  for (const record of status.output.split('\0').slice(0, -1)) {
    if (record.startsWith('?? ')) file(record.slice(3)).untracked = true;
  }
  return { files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
    truncated: unstaged.truncated || staged.truncated || status.truncated };
}

export async function readFileDiff(cwd: string, file: FileChange, signal?: AbortSignal): Promise<string> {
  if (file.untracked) return 'Untracked path — contents are not read by this review.';
  const root = await repositoryRoot(cwd, signal);
  const sections = await Promise.all([
    file.unstaged ? runGit(root, ['diff', ...diffArgs, '--', file.path], signal).then(result => `Unstaged changes\n${shown(result).trimEnd() || 'No changes'}`) : '',
    file.staged ? runGit(root, ['diff', '--cached', ...diffArgs, '--', file.path], signal).then(result => `Staged changes\n${shown(result).trimEnd() || 'No changes'}`) : '',
  ]);
  return bounded(sections.filter(Boolean).join('\n\n') || 'No changes');
}

export async function readWorkingDiff(cwd: string, signal?: AbortSignal): Promise<string> {
  const [unstaged, staged, status] = await Promise.all([
    runGit(cwd, ['diff', ...diffArgs], signal),
    runGit(cwd, ['diff', '--cached', ...diffArgs], signal),
    runGit(cwd, ['status', '--short', '--no-renames', '--untracked-files=normal'], signal),
  ]);
  const untracked = displayText(status.output).split('\n').filter(line => line.startsWith('?? ')).map(line => line.slice(3));
  if (status.truncated) untracked.push('[Untracked path list truncated]');
  return bounded([
    `Unstaged changes\n${shown(unstaged).trimEnd() || 'No changes'}`,
    `Staged changes\n${shown(staged).trimEnd() || 'No changes'}`,
    `Untracked paths (contents not read)\n${untracked.join('\n') || 'None'}`,
  ].join('\n\n'));
}
