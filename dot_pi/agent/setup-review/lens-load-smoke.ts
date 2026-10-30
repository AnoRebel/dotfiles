import assert from 'node:assert/strict';
import { agentDir, sdk } from '../tests/preload.ts';

// Registration only: no session_start, model request, LSP launch or tool execution.
const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/lens/index.ts`], '/tmp', '/tmp/pi-lens-route-smoke', sdk.createEventBus());
assert.equal(loaded.errors.length, 0, JSON.stringify(loaded.errors));
assert.equal(loaded.extensions.length, 1);
const extension = loaded.extensions[0]!;
assert.ok(extension.tools.has('lens_diagnostics'), 'canonical diagnostics tool must remain registered');
assert.ok(extension.commands.has('lens-widget-toggle'), 'canonical visibility command must remain registered');
assert.ok(extension.handlers.has('session_start'), 'canonical lifecycle must remain registered');
console.log(`PASS: wrapped upstream pi-lens registered ${extension.tools.size} tools, ${extension.commands.size} commands and its original lifecycle`);
