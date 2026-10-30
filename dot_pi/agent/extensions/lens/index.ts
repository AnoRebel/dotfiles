import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { wrapLensApi } from './route.js';

export default async function lensExtension(pi: ExtensionAPI): Promise<void> {
  const entry = new URL('../../npm/node_modules/pi-lens/dist/index.js', import.meta.url).pathname;
  const upstream = await import(entry);
  if (typeof upstream.default !== 'function') throw new Error('Installed pi-lens entry is unavailable');
  await upstream.default(wrapLensApi(pi));
}
