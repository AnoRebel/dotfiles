import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { agentDir, runtimeNodeModules, sdk } from '../tests/preload.ts';
try {
  const settingsManager = sdk.SettingsManager.inMemory(JSON.parse(fs.readFileSync(path.join(agentDir, 'settings.json'), 'utf8')));
  const { DefaultPackageManager } = await import(path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/core/package-manager.js'));
  const resolved = await new DefaultPackageManager({ cwd: '/home/ano', agentDir, settingsManager }).resolve();
  const paths = resolved.extensions.filter((entry: any) => entry.enabled).map((entry: any) => entry.path);
  const loaded = await sdk.discoverAndLoadExtensions(paths, '/home/ano', path.join(agentDir, 'setup-review', 'registration-only'));
  assert.deepEqual(loaded.errors, []);
  const owners = loaded.extensions.filter((extension: any) => extension.commands.has('settings-hub'));
  assert.equal(owners.length, 1); assert.match(owners[0].path, /extensions\/settings-hub\/index\.ts$/);
  assert.deepEqual([...owners[0].commands.keys()], ['settings-hub']);
  assert.equal(owners[0].shortcuts.size, 0); assert.equal(owners[0].tools.size, 0);
  assert.equal(loaded.extensions.some((extension: any) => extension.commands.has('settings')), false, 'native /settings stays native');
  for (const name of ['todo', 'ask_user_question']) assert.equal(loaded.extensions.filter((extension: any) => extension.tools.has(name)).length, 1);
  for (const name of ['write', 'edit']) {
    const tools = loaded.extensions.filter((extension: any) => extension.tools.has(name)); assert.equal(tools.length, 1);
    assert.match(tools[0].path, /pi-remote-workspace\/extensions\/index\.ts$/);
  }
  console.log(`Settings hub registration passed: ${loaded.extensions.length} extensions; one settings-hub command, no new shortcuts/tools, native settings and original execution owners retained.`);
  console.log('Registration only: no session start, model/tool execution, browser, coding agents or reload.');
} catch { console.error('Settings hub registration audit failed (details withheld; inspect locally without dumping settings).'); process.exitCode = 1; }
