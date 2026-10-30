import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), '.pi', 'agent');
const version = fs.readFileSync(path.join(agentDir, 'install', 'current-version'), 'utf8').trim();
if (!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw new Error('Invalid managed Pi version');
export const runtimeNodeModules = path.join(agentDir, 'install', 'releases', version, 'node_modules');
export const sdk = await import(path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/index.js'));
export const tui = await import(path.join(runtimeNodeModules, '@earendil-works/pi-tui/dist/index.js'));
// Match Pi's peer-aware loader for local modules with runtime SDK/TUI imports.
const { createJiti } = await import(path.join(runtimeNodeModules, 'jiti/lib/jiti.mjs'));
export const loadLocal = createJiti(import.meta.url, { alias: {
  '@earendil-works/pi-coding-agent': path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/index.js'),
  '@earendil-works/pi-tui': path.join(runtimeNodeModules, '@earendil-works/pi-tui/dist/index.js'),
  '@earendil-works/pi-ai': path.join(runtimeNodeModules, '@earendil-works/pi-ai/dist/index.js'),
} });
