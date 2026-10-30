import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { sdk, tui } from '../../tests/preload.ts';

const loaded = await sdk.discoverAndLoadExtensions([`${import.meta.dir}/index.ts`], '/tmp', '/tmp/pi-preview-loader-only');
expect(loaded.errors).toEqual([]);
const extension = loaded.extensions[0];
const start = extension.handlers.get('session_start')![0];
const stop = extension.handlers.get('session_shutdown')![0];

test('preview observes redraws without taking over the queue/powerline editor', async () => {
  const file = path.join(os.tmpdir(), `pi-clipboard-${crypto.randomUUID()}.png`);
  fs.writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=', 'base64'));
  let text = '', widgetFactory: any, component: any;
  let ready!: () => void;
  const rendered = new Promise<void>(resolve => { ready = resolve; });
  const originalEditor = () => undefined;
  const ctx: any = { hasUI: true, mode: 'tui', ui: {
    getEditorComponent: () => originalEditor,
    getEditorText: () => text,
    setEditorComponent: () => { throw new Error('Must not replace the queue/powerline editor'); },
    setWidget: (_key: string, next: any) => { widgetFactory = next; },
    notify() {},
  } };
  try {
    await start({}, ctx);
    expect(typeof widgetFactory).toBe('function');
    const terminal = { rows: 40, columns: 80 };
    component = widgetFactory({ requestRender: ready, terminal }, { fg: (_color: string, value: string) => value });
    expect(component.render(80)).toEqual([]);
    text = `Caption ${file}`;
    expect(component.render(80).join('\n')).toContain('1 pasted image');
    await rendered;
    const lines = component.render(80);
    expect(lines[0]).toBe('');
    expect(lines[1]).toContain('1 pasted image');
    expect(lines[2]).toBe('');
    expect(lines.at(-1)).toBe('');
    expect(lines.join('\n')).not.toContain(path.basename(file));
    for (const width of [1, 2, 10, 20, 40, 80, 120, 200]) {
      for (const line of component.render(width)) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
    }
    expect(lines.join('\n')).not.toContain('loading');
    terminal.rows = 8;
    expect(component.render(80)).toHaveLength(1);
    terminal.rows = 40;
    component.invalidate();
    expect(component.render(80)[0]).toBe('');
    expect(text).toBe(`Caption ${file}`);
    expect(ctx.ui.getEditorComponent()).toBe(originalEditor);
    text = '';
    expect(component.render(80)).toEqual([]);
    await stop({}, ctx);
    expect(widgetFactory).toBeUndefined();
  } finally {
    component?.dispose();
    fs.rmSync(file, { force: true });
  }
}, 10000);

test('headless sessions do not mount a preview widget', async () => {
  await start({}, { hasUI: false, mode: 'print', ui: {
    setWidget: () => { throw new Error('Headless UI must not be used'); },
  } });
});
