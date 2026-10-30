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
      let preview: Awaited<ReturnType<typeof loadPreview>> | undefined;
      const images = new Map<number, Image>();
      let generation = 0, closed = false;
      const dispose = () => { closed = true; generation++; preview = undefined; images.clear(); };
      disposePreview = dispose;
      return {
        render(width) {
          // Observe redraws without wrapping/replacing the queue or powerline editor.
          const files = clipboardImages(ctx.ui.getEditorText());
          const next = files.join('\0');
          if (next !== signature) {
            signature = next;
            const request = ++generation;
            preview = undefined;
            images.clear();
            const file = files.at(-1);
            label = file ? `${files.length} pasted image${files.length === 1 ? '' : 's'} · ${path.extname(file).slice(1).toUpperCase()} preview${files.length > 1 ? ' · latest shown' : ''}` : '';
            status = file ? 'loading preview…' : '';
            if (file) {
              // Read once asynchronously; cache image layouts separately for each height.
              queueMicrotask(() => {
                if (closed || request !== generation) return;
                void loadPreview(file).then(loaded => {
                  if (closed || request !== generation) return;
                  preview = loaded;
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
          const heading = truncateToWidth(theme.fg('muted', label), width);
          const rows = tui.terminal?.rows ?? 24;
          // Keep the composer usable on short screens; the attachment is still sent.
          if (rows < 12) return [heading];
          const height = Math.max(1, Math.min(10, Math.floor((rows - 10) / 2)));
          let image = images.get(height);
          if (preview && !image) {
            image = new Image(preview.data, preview.mimeType, { fallbackColor: value => theme.fg('muted', value) },
              { maxWidthCells: 80, maxHeightCells: height, filename: 'pasted-image' });
            images.set(height, image);
          }
          return ['', heading, '',
            ...(image ? image.render(width) : [truncateToWidth(theme.fg('muted', status), width)]), ''];
        },
        invalidate: () => { for (const image of images.values()) image.invalidate(); },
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
