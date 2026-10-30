import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { agentDir, runtimeNodeModules, sdk } from '../tests/preload.ts';

try {
const settingsManager = sdk.SettingsManager.inMemory(JSON.parse(fs.readFileSync(path.join(agentDir, 'settings.json'), 'utf8')));
const { DefaultPackageManager } = await import(path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/core/package-manager.js'));
const resolved = await new DefaultPackageManager({ cwd: '/tmp', agentDir, settingsManager }).resolve();
const paths = resolved.extensions.filter((entry: any) => entry.enabled).map((entry: any) => entry.path);
const loaded = await sdk.discoverAndLoadExtensions(paths, '/tmp', path.join(agentDir, 'setup-review', 'registration-only'));
assert.deepEqual(loaded.errors, [], 'Effective extension registration must succeed');
const shortcuts = new Map<string, string[]>();
for (const extension of loaded.extensions) {
  for (const key of extension.shortcuts.keys()) {
    const normalized = key.toLowerCase();
    shortcuts.set(normalized, [...(shortcuts.get(normalized) ?? []), extension.path]);
  }
}
const collisions = [...shortcuts].filter(([, owners]) => owners.length > 1);
assert.deepEqual(collisions, [], 'No duplicate active shortcut registrations');
for (const name of ['todo', 'ask_user_question']) {
  assert.equal(loaded.extensions.filter(extension => extension.tools.has(name)).length, 1, `${name} must have exactly one owner`);
}
assert.equal(paths.filter((entry: string) => /extensions\/lens\/index\.ts$/.test(entry)).length, 1);
assert.equal(paths.some((entry: string) => /npm\/node_modules\/pi-lens\//.test(entry)), false);
console.log(`Registration-only audit passed: ${loaded.extensions.length} extensions, ${shortcuts.size} unique shortcuts; one TODO/question/lens owner.`);
console.log('No session_start, tools, models, child agents or network tool calls executed.');
} catch (error) {
  console.error('Registration audit failed:', error);
  process.exitCode = 1;
}
