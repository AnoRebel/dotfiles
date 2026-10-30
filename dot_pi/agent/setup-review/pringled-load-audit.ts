import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { agentDir, runtimeNodeModules, sdk } from '../tests/preload.ts';
try {
const settingsManager = sdk.SettingsManager.inMemory(JSON.parse(fs.readFileSync(path.join(agentDir, 'settings.json'), 'utf8')));
const { DefaultPackageManager } = await import(path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/core/package-manager.js'));
const resolved = await new DefaultPackageManager({ cwd: '/home/ano', agentDir, settingsManager }).resolve();
const paths = resolved.extensions.filter((entry: any) => entry.enabled).map((entry: any) => entry.path);
assert.equal(paths.filter((p: string) => /extensions\/pringled\/index\.ts$/.test(p)).length, 1, 'one local Pringled integration');
assert.deepEqual(paths.filter((p: string) => /node_modules\/pi-(?:away|heads-up|next-prompt|feedback|polish)\/extensions\//.test(p)), [], 'no direct upstream duplicates/chrome');
const loaded = await sdk.discoverAndLoadExtensions(paths, '/home/ano', path.join(agentDir, 'setup-review', 'registration-only'));
assert.deepEqual(loaded.errors, []);
for (const name of ['recap', 'heads-up', 'next', 'helpers', 'feedback']) {
  const owners = loaded.extensions.filter(extension => extension.commands.has(name));
  assert.equal(owners.length, 1, `${name} must have one owner`);
  assert.match(owners[0].path, /extensions\/pringled\/index\.ts$/);
}
for (const name of ['write', 'edit']) {
  const owners = loaded.extensions.filter(extension => extension.tools.has(name));
  assert.equal(owners.length, 1);
  assert.match(owners[0].path, /pi-remote-workspace\/extensions\/index\.ts$/);
}
const shortcuts = new Set<string>();
for (const extension of loaded.extensions) for (const name of extension.shortcuts.keys()) {
  assert.equal(shortcuts.has(name.toLowerCase()), false, `duplicate shortcut ${name}`); shortcuts.add(name.toLowerCase());
}
console.log(`Pringled registration passed: ${loaded.extensions.length} extensions, five unique local commands, ${shortcuts.size} unique shortcuts, routed write/edit retained; no upstream chrome/duplicates.`);
console.log('Factory registration only: no session_start, tools, model calls, browser or coding agents.');
} catch (error) { console.error('Pringled registration audit failed:', error); process.exitCode = 1; }
