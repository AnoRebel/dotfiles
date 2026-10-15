import path from 'node:path';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { Image, truncateToWidth } from '@earendil-works/pi-tui';
import { clipboardImages, loadPreview } from './preview.ts';

export default function (pi: ExtensionAPI) {
  const widget = 'clipboard-image-preview';
  let disposePreview: (() => void) | undefined;
  pi.on('session_start', (_event, ctx) => {
    disposePreview?.();
    disposePreview = undefined;
    if (!ctx.hasUI || ctx.mode !== 'tui') return;
    ctx.ui.setWidget(widget, (tui, theme) => {
      let signature = '', label = '', status = '';
      let image: Image | undefined;
      let generation = 0, closed = false;
      const dispose = () => { closed = true; generation++; image = undefined; };
      disposePreview = dispose;
      return {
        render(width) {
          // Observe redraws without wrapping/replacing the queue or powerline editor.
          const files = clipboardImages(ctx.ui.getEditorText());
          const next = files.join('\0');
          if (next !== signature) {
            signature = next;
            const request = ++generation;
            image = undefined;
            const file = files.at(-1);
            label = file ? `${files.length} pasted image${files.length === 1 ? '' : 's'} · latest: ${path.basename(file)}` : '';
            status = file ? 'loading preview…' : '';
            if (file) {
              // File I/O and image construction stay outside the rendering path.
              queueMicrotask(() => {
                if (closed || request !== generation) return;
                void loadPreview(file).then(preview => {
                  if (closed || request !== generation) return;
                  image = new Image(preview.data, preview.mimeType, { fallbackColor: value => theme.fg('muted', value) },
                    { maxWidthCells: 32, maxHeightCells: 4, filename: path.basename(file) });
                  status = '';
                }).catch(error => {
                  if (!closed && request === generation) status = String(error);
                }).finally(() => {
                  if (!closed && request === generation) tui.requestRender();
                });
              });
            }
          }
          if (!label) return [];
          return [truncateToWidth(theme.fg('muted', label), width),
            ...(image ? image.render(width) : [truncateToWidth(theme.fg('muted', status), width)])];
        },
        invalidate: () => image?.invalidate(),
        dispose,
      };
    });
  });
  pi.on('session_shutdown', (_event, ctx) => {
    disposePreview?.();
    disposePreview = undefined;
    if (ctx.hasUI && ctx.mode === 'tui') ctx.ui.setWidget(widget, undefined);
  });
}
