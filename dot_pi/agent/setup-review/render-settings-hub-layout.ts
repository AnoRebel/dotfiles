import fs from 'node:fs';
import assert from 'node:assert/strict';
import { agentDir, loadLocal, runtimeNodeModules, tui } from '../tests/preload.ts';

// Offline rendering only: in-memory defaults, no sessions, owners, settings writes or provider calls.
const { createSettingsHubView }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/view.ts`);
const { createHubState }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/state.ts`);
const { buildHubRows }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
const { resolveConfig }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/config.ts`);
const { getThemeByName } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`);
const resolved = resolveConfig({}), initial = { general: { quietStartup: true, collapseChangelog: false }, appearance: resolved.config, helpers: { recap: false, 'heads-up': false, next: false } };
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function ansiHtml(input: string): string {
  let result = '', offset = 0, fg = '', bg = '', bold = false, underline = false;
  for (const match of input.matchAll(/\x1b\[([\d;]*)m/g)) {
    const style = [fg && `color:${fg}`, bg && `background:${bg}`, bold && 'font-weight:700', underline && 'text-decoration:underline'].filter(Boolean).join(';');
    result += `<span style="${style}">${escape(input.slice(offset, match.index))}</span>`;
    const codes = match[1].split(';').map(Number);
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i];
      if (c === 0) { fg = ''; bg = ''; bold = false; underline = false; }
      if (c === 1) bold = true;
      if (c === 22) bold = false;
      if (c === 4) underline = true;
      if (c === 24) underline = false;
      if (c === 39) fg = '';
      if (c === 49) bg = '';
      if ((c === 38 || c === 48) && codes[i + 1] === 2) {
        const color = `rgb(${codes.slice(i + 2, i + 5).join(',')})`;
        if (c === 38) fg = color; else bg = color;
        i += 4;
      }
    }
    offset = match.index! + match[0].length;
  }
  return result + escape(input.slice(offset));
}
const shots: { label: string; html: string }[] = [];
for (const [name, themeName, width, height, tab] of [
  ['wide-appearance', 'dark', 180, 48, 'appearance'],
  ['narrow-appearance', 'dark', 80, 32, 'appearance'],
  ['wide-general', 'dark', 180, 40, 'general'],
  ['light-appearance', 'light', 140, 38, 'appearance'],
] as const) {
  const state = createHubState(initial, initial); state.tab = tab;
  const view = createSettingsHubView({ state, getViewport: () => ({ width, height }), getTheme: () => getThemeByName(themeName),
    getRows: (tab: any) => buildHubRows({ tab, snapshot: state.read(), commands: [{ name: 'atelier' }, { name: 'remote' }], appearance: {
      available: true, values: initial.appearance, stored: {}, provenance: resolved.displayProvenance,
      panels: initial.appearance.sidebarPanelLayout.map((entry: any) => ({ ...entry, title: entry.id, available: true })), sidebar: { presentation: 'shown' },
    } }),
    requestRender() {}, isSaving: () => false, onAction() {}, onChange() {}, onReorder() {},
  });
  const lines = view.render(width);
  assert.equal(lines.length, height);
  for (const line of lines) assert.equal(tui.visibleWidth(line), width);
  const plain = tui.stripTerminalSequences(lines.join('\n'));
  assert(plain.includes('Settings')); assert(plain.includes('Save user defaults'));
  assert(!plain.includes('HELP ·'));
  fs.writeFileSync(`${agentDir}/setup-review/settings-hub-native-${name}.ansi`, lines.join('\n'));
  shots.push({ label: `${name} · ${width} × ${height}`, html: `<section class="${themeName}"><h2>${name} · ${width} × ${height}</h2><div class="scroll"><pre>${lines.map(ansiHtml).join('\n')}</pre></div></section>` });
}
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Native settings hub render check</title><style>body{margin:0;padding:20px;background:#11151a;color:#c4cbd4;font:14px/1.5 monospace}h1{font-size:18px}p{color:#88919c;font-size:13px}h2{font-size:13px;margin:0;padding:12px 0;color:#88919c}section{margin-bottom:24px}.scroll{overflow:auto}pre{font:14px/20px "DejaVu Sans Mono",monospace;display:inline-block;margin:0;background:#080a0c;color:#d4d4d4}.light pre{background:#f7f7f5;color:#202124}</style></head><body><h1>Native settings hub · implementation render check</h1><p>These frames come from the actual TypeScript TUI renderer, not an HTML re-creation. Offline fixtures use product defaults; no live settings are changed. Terminal font metrics and the active Pi theme remain host-controlled.</p>${shots.map(s => s.html).join('')}</body></html>`;
fs.writeFileSync(`${agentDir}/setup-review/settings-hub-native-layout.html`, html);
console.log(`PASS: ${shots.length} actual native frames bounded and exported to setup-review/settings-hub-native-layout.html`);
