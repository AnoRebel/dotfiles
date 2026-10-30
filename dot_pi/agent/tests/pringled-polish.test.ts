import { test, expect } from 'bun:test';
import { agentDir, loadLocal, tui } from './preload.ts';

test('Pringled polish keeps tool execution and native write/rich renderers without chrome or instruction changes', async () => {
  const { default: polish }: any = await loadLocal.import(`${agentDir}/extensions/pringled/polish.ts`);
  const handlers = new Map<string, Function[]>(); let resolve: any;
  const pi: any = { on: (n: string, f: Function) => handlers.set(n, [...handlers.get(n) ?? [], f]),
    registerToolRenderer: (f: any) => { resolve = f; },
    registerTool() { throw Error('No executor replacement'); }, registerShortcut() { throw Error('No shortcut replacement'); } };
  await polish(pi);
  expect(handlers.has('before_agent_start')).toBe(false);
  const ctx: any = { hasUI: false, sessionManager: { getBranch: () => [] },
    ui: { setEditorComponent() { throw Error('No chrome editor'); }, setWorkingMessage() { throw Error('No duplicate activity'); } } };
  for (const f of handlers.get('session_start') ?? []) await f({}, ctx);
  const imageView = { render: () => ['ORIGINAL_IMAGE'], invalidate() {} };
  let nativeCalls = 0;
  const native = { renderCall: () => imageView, renderResult: () => { nativeCalls++; return imageView; } };
  expect(resolve('write', () => native)).toBe(native);
  const theme: any = { fg: (_c: string, text: string) => text };
  const read = resolve('read', () => native);
  expect(read.renderResult({ content: [{ type: 'image', data: 'x', mimeType: 'image/png' }] }, { expanded: false }, theme, {})).toBe(imageView);
  expect(read.renderResult({ content: [{ type: 'text', text: 'details' }] }, { expanded: true }, theme, {})).toBe(imageView);
  const edit = resolve('edit', () => native);
  expect(edit.renderResult({ content: [{ type: 'text', text: 'no supported diff' }] }, { expanded: false }, theme, {})).toBe(imageView);
  expect(nativeCalls).toBe(3);
  const call = read.renderCall({ path: '/tmp/a' }, theme, { toolCallId: 'history', expanded: false, invalidate() {} });
  for (const width of [1,5,20,80]) for (const row of call.render(width)) expect(tui.visibleWidth(row)).toBeLessThanOrEqual(width);
  for (const f of handlers.get('session_shutdown') ?? []) await f({}, ctx);
});
