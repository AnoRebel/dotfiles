import { test, expect } from 'bun:test';
import { sdk, tui } from '../../tests/preload.ts';
const { discoverAndLoadExtensions } = sdk;
const { visibleWidth } = tui;

const loaded = await discoverAndLoadExtensions([`${import.meta.dir}/index.ts`], '/tmp', '/tmp/pi-diff-loader-only');
expect(loaded.errors).toEqual([]);
const command = loaded.extensions[0].commands.get('diff')!;

test('real extension overlay fits wide, narrow and tiny terminals and releases its interaction', async () => {
  const terminal = { columns: 200, rows: 24 };
  let finishes = 0;
  const ctx: any = {
    hasUI: true, mode: 'tui', cwd: '/tmp',
    ui: { custom: async (factory: any, options: any) => {
      const view = factory({ terminal, requestRender() {} }, { fg: (_color: string, text: string) => text }, {}, () => { finishes++; });
      try {
        await view.refresh(); // A non-repository error still renders safely.
        expect(options.overlay).toBe(true);
        expect(options.overlayOptions()).toMatchObject({ anchor: 'right-center', width: 90 });
        // Include wide and combining characters in the real rendering path.
        view.lines = ['Unstaged changes', '+界🙂e\u0301'.repeat(100), ...Array.from({ length: 100 }, (_, i) => `+line ${i}`)];
        for (const width of [90, 78, 20, 4, 1]) {
          terminal.columns = width + 2;
          for (const line of view.render(width)) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
          expect(view.render(width).length).toBeLessThanOrEqual(terminal.rows - 2);
        }
        terminal.columns = 80;
        expect(options.overlayOptions()).toMatchObject({ anchor: 'center', width: 78 });
        view.handleInput('\u001b[F'); // End
        expect(view.render(78).join('\n')).toContain('line 99');
        view.handleInput('\u001b[H'); // Home
        expect(view.render(78).join('\n')).toContain('Unstaged changes');
        terminal.rows = 3;
        expect(view.render(78)).toHaveLength(1);
        view.handleInput('\u001b');
        view.handleInput('\u001b');
        expect(finishes).toBe(1);
      } finally { view.dispose(); }
    } },
  };
  await command.handler('', ctx);
});

test('headless mode does not open a terminal interaction', async () => {
  const notices: string[] = [];
  await command.handler('', { hasUI: false, mode: 'print', ui: {
    notify: (message: string) => notices.push(message),
    custom: () => { throw new Error('Headless UI must not open'); },
  } } as any);
  expect(notices).toEqual(['/diff requires the terminal UI']);
});
