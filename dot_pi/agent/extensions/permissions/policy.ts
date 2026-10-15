import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parse } from 'unbash';
import { minimatch } from 'minimatch';
// Pinned pi-guard is used only as an AST/extraction library; its extension,
// subsequence matcher and permission defaults are deliberately NOT loaded.
import { extractAllCommandsFromAST } from 'pi-guard/src/extract.ts';
import { expandWrapperCommands } from 'pi-guard/src/wrappers.ts';
import { getCommandName, getCommandArgs } from 'pi-guard/src/resolve.ts';

export interface Request { tool: string; input: Record<string, unknown>; cwd: string; label?: string }
export interface Rule {
  id: string; action: 'allow' | 'ask' | 'deny'; tool: string; workspace?: string;
  exact?: string; argv?: string[]; path?: string;
}
export interface Config {
  version: 1; rememberScope: 'session' | 'project' | 'global'; rules: Rule[];
  mode?: 'strict' | 'destructive'; typingIdleMs?: number;
}
export interface Analysis { commands: { argv: string[]; display: string }[]; broadSafe: boolean; reason?: string }

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
function stable(value: unknown): Json {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  throw new Error('Permission arguments must be JSON values');
}
export const hash = (value: unknown): string => crypto.createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');

// Match Pi 1.0's native file-tool spelling/lexical resolution, then follow
// existing symlinks, including parents of missing write targets. Tested against
// the actual native write tool: ~, @, file URLs, Unicode spaces and link/.. .
export function canonicalTarget(cwd: string, input: string): string {
  input = input.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ').replace(/^@/, '');
  if (input === '~') input = os.homedir();
  else if (input.startsWith('~/')) input = path.join(os.homedir(), input.slice(2));
  if (input.startsWith('file://')) input = fileURLToPath(input);
  const absolute = path.resolve(cwd, input);
  let current = path.parse(absolute).root;
  for (const segment of absolute.split(path.sep)) {
    if (!segment || segment === '.') continue;
    if (segment === '..') { current = path.dirname(current); continue; }
    current = path.join(current, segment);
    try { current = fs.realpathSync.native(current); }
    catch (error: any) { if (error.code !== 'ENOENT') throw error; }
  }
  return current;
}

function staticWord(word: any): boolean {
  if (!word || typeof word.value !== 'string') return false;
  if (!word.parts) return /^[A-Za-z0-9_./:@%+=,-]+$/.test(word.text);
  const literal = (part: any): boolean => part.type === 'Literal' || part.type === 'SingleQuoted' ||
    (part.type === 'DoubleQuoted' && part.parts.every(literal));
  return word.parts.every(literal);
}
function simpleTree(node: any): boolean {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'Script' || node.type === 'Pipeline' || node.type === 'AndOr') return node.commands.every(simpleTree);
  if (node.type === 'Statement') return !node.redirects.length && simpleTree(node.command);
  if (node.type !== 'Command') return false;
  return !node.prefix.length && !node.redirects.length && staticWord(node.name) && node.suffix.every(staticWord);
}
const opaqueExecutors = new Set(['eval', 'source', '.', 'exec', 'cd', 'pushd', 'popd', 'alias', 'unalias', 'function', 'command', 'builtin', 'enable', 'export', 'set', 'unset']);

export function analyzeCommand(command: string): Analysis {
  try {
    const ast = parse(command);
    if (ast.errors?.length) throw new Error('Shell parser reported errors');
    const refs = expandWrapperCommands(extractAllCommandsFromAST(ast, command)).commands;
    const commands = refs.map(ref => {
      const argv = [getCommandName(ref), ...getCommandArgs(ref)];
      return { argv, display: argv.map(arg => /^[\w./:@%+=,-]+$/.test(arg) ? arg : JSON.stringify(arg)).join(' ') };
    });
    const broadSafe = commands.length > 0 && simpleTree(ast) && commands.every(({ argv }) => {
      const executable = argv[0];
      if (!executable) return false;
      return !opaqueExecutors.has(executable) &&
        !['bash', 'sh', 'zsh', 'fish', 'sudo', 'env', 'xargs', 'find', 'fd', 'nice', 'nohup', 'strace'].includes(path.basename(executable)) &&
        !(executable === 'git' && argv[1]?.startsWith('-'));
    });
    return { commands, broadSafe, ...(!broadSafe ? { reason: 'Dynamic shell syntax, wrappers, redirects or scope changes: exact approval only.' } : {}) };
  } catch {
    return { commands: [], broadSafe: false, reason: 'Unsupported/malformed shell syntax: exact approval only.' };
  }
}
export function subcommandPattern(argv: string[]): string[] {
  const name = argv[0], sub = argv[1];
  if (!name || !sub || sub.startsWith('-')) return [...argv];
  // Do not infer reusable interpreter/launcher policy from one script call.
  if (['node', 'python', 'python3', 'ruby', 'perl', 'php', 'bash', 'sh', 'zsh', 'eval'].includes(name) ||
    (['npm', 'pnpm', 'yarn', 'bun'].includes(name) && ['exec', 'dlx', 'x'].includes(sub))) return [...argv];
  const nested = (name === 'git' && ['remote', 'worktree', 'submodule', 'notes', 'reflog', 'stash', 'bisect', 'sparse-checkout'].includes(sub)) ||
    (['npm', 'pnpm', 'yarn', 'bun'].includes(name) && sub === 'run') ||
    (name === 'docker' && ['compose', 'container', 'image', 'volume', 'network', 'builder'].includes(sub)) ||
    (name === 'kubectl' && ['rollout', 'config', 'auth'].includes(sub));
  const depth = nested ? 3 : 2;
  if (argv.length < depth || argv.slice(0, depth).some(x => x.startsWith('-'))) return [...argv];
  return [...argv.slice(0, depth), '**'];
}

function validateArgv(pattern: string[]): void {
  if (!Array.isArray(pattern) || !pattern.length || pattern.some(x => typeof x !== 'string' || !x.length)) throw new Error('argv must be nonempty strings');
  const executable = pattern[0];
  if (!executable || !/^[A-Za-z0-9_./+-]+$/.test(executable)) throw new Error('Executable must be literal, never a glob');
  if (pattern.slice(0, -1).some(x => x === '**')) throw new Error('** is allowed only as a trailing argument-rest marker');
  if (pattern.some(x => /[\x00-\x1f]/.test(x))) throw new Error('Control characters are not allowed in argv rules');
}
export function commandMatches(pattern: string[], argv: string[]): boolean {
  validateArgv(pattern);
  const rest = pattern.at(-1) === '**';
  const fixed = rest ? pattern.slice(0, -1) : pattern;
  if (argv.length < fixed.length || (!rest && argv.length !== fixed.length)) return false;
  return fixed.every((token, i) => {
    const argument = argv[i];
    return argument !== undefined && (i === 0 ? token === argument : minimatch(argument, token, { dot: true, nonegate: true, noext: true, nobrace: true, nocase: false }));
  });
}
export function validateConfig(value: any): Config {
  if (value?.mode !== undefined && !['strict', 'destructive'].includes(value.mode)) throw new Error('Permission mode must be strict or destructive');
  if (value?.typingIdleMs !== undefined && (!Number.isInteger(value.typingIdleMs) || value.typingIdleMs < 0 || value.typingIdleMs > 5000)) throw new Error('typingIdleMs must be an integer from 0 to 5000');
  if (!value || value.version !== 1 || !Array.isArray(value.rules) || !['session', 'project', 'global'].includes(value.rememberScope ?? 'project')) throw new Error('Invalid permissions config');
  const ids = new Set<string>();
  for (const r of value.rules) {
    if (!r || typeof r.id !== 'string' || !r.id || ids.has(r.id) || !['allow', 'ask', 'deny'].includes(r.action) || typeof r.tool !== 'string' || !r.tool || (r.workspace !== undefined && (typeof r.workspace !== 'string' || !path.isAbsolute(r.workspace)))) throw new Error('Invalid permission rule');
    ids.add(r.id);
    if ([r.exact, r.argv, r.path].filter(x => x !== undefined).length !== 1) throw new Error('A rule needs exactly one of exact, argv or path');
    if (r.exact !== undefined && !/^[a-f0-9]{64}$/.test(r.exact)) throw new Error('Invalid exact hash');
    if (r.argv !== undefined) { if (r.tool !== 'bash') throw new Error('argv rules require bash'); validateArgv(r.argv); }
    if (r.path !== undefined && (!['write', 'edit'].includes(r.tool) || typeof r.path !== 'string' || !path.isAbsolute(r.path))) throw new Error('Path grants require absolute write/edit paths');
  }
  return { ...value, rememberScope: value.rememberScope ?? 'project' };
}
function routineCommand(argv: string[]): boolean {
  const [command, sub, script] = argv;
  if (!command) return false;
  if (['pwd', 'ls', 'cat', 'head', 'tail', 'wc', 'file', 'stat', 'which', 'whoami', 'uname', 'du', 'df', 'echo', 'printf', 'test', 'true', 'false'].includes(command)) return true;
  if (['rg', 'grep'].includes(command)) return !argv.some(arg => arg === '--pre' || arg.startsWith('--pre='));
  if (command === 'git') return ['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'ls-tree', 'blame'].includes(sub ?? '');
  // ponytail: named project scripts are trusted code, not sandboxed. Keep
  // opaque launchers/install/deploy scripts gated; add explicit rules as needed.
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(command)) return sub === 'test' || (sub === 'run' && /^(test|build|dev|lint|check|typecheck)(:|$)/.test(script ?? ''));
  return false;
}
function routineRequest(config: Config, request: Request, analysis: Analysis | undefined, target: string | undefined, workspace: string): boolean {
  if (request.tool === 'todo' && ['create', 'update', 'list', 'get', 'delete', 'clear'].includes(String(request.input.action))) return true;
  if (config.mode !== 'destructive') return false;
  if (target !== undefined) {
    const relative = path.relative(workspace, target);
    const external = relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
    const protectedPath = /(?:^|[/\\])\.(?:pi|git|ssh|aws|claude|kube|local|config|gnupg)(?:[/\\]|$)|(?:^|[/\\])\.(?:env(?:\.[^/\\]*)?|npmrc|netrc)$|\.(?:pem|key)$|(?:^|[/\\])(?:auth|credentials)\.json$/.test(target);
    return !external && !protectedPath;
  }
  return !!analysis?.broadSafe && request.input.isAgent !== true && analysis.commands.every(command => routineCommand(command.argv));
}
export function assess(config: Config, request: Request): { action: 'allow' | 'ask' | 'deny'; analysis?: Analysis } {
  const workspace = canonicalTarget(request.cwd, '.');
  const rules = config.rules.filter(r => (!r.workspace || r.workspace === workspace) && minimatch(request.tool, r.tool, { nonegate: true, noext: true, nobrace: true }));
  const analysis = request.tool === 'bash' ? analyzeCommand(String(request.input.command ?? '')) : undefined;
  const exact = hash(request.input);
  const target = ['write', 'edit'].includes(request.tool) && typeof request.input.path === 'string' ? canonicalTarget(request.cwd, request.input.path) : undefined;
  const common = (r: Rule) => r.exact === exact || (target !== undefined && r.path !== undefined && minimatch(target, r.path, { dot: true, nonegate: true, noext: true, nobrace: true }));
  const commandRule = (r: Rule, argv: string[]) => r.argv !== undefined && commandMatches(r.argv, argv);
  // A denial of ANY extracted component vetoes an exact grant of the whole call.
  if (rules.some(r => r.action === 'deny' && (common(r) || analysis?.commands.some(c => commandRule(r, c.argv))))) return { action: 'deny', analysis };
  if (rules.some(r => r.action === 'ask' && (common(r) || analysis?.commands.some(c => commandRule(r, c.argv))))) return { action: 'ask', analysis };
  if (rules.some(r => r.action === 'allow' && common(r))) return { action: 'allow', analysis };
  if (analysis?.broadSafe && request.input.isAgent !== true && analysis.commands.every(c => rules.some(r => r.action === 'allow' && commandRule(r, c.argv)))) return { action: 'allow', analysis };
  if (routineRequest(config, request, analysis, target, workspace)) return { action: 'allow', analysis };
  return { action: 'ask', analysis };
}
