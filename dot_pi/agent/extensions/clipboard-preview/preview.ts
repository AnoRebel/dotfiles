import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LIMIT = 5 * 1024 * 1024;
const mimeTypes: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
const tmp = os.tmpdir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = new RegExp(`(?:^|[\\s"'(@])(${tmp}/pi-clipboard-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.(?:png|jpe?g|gif|webp|bmp))(?![\\w.-])`, 'gi');

export function clipboardImages(text: string): string[] {
  const images = new Set<string>();
  for (const match of text.matchAll(pattern)) { images.delete(match[1]); images.add(match[1]); }
  return [...images];
}

export async function loadPreview(file: string): Promise<{ data: string; mimeType: string }> {
  if (clipboardImages(file)[0] !== file) throw new Error('Not a Pi clipboard image');
  const handle = await fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('Preview requires a regular file');
    if (stat.size > LIMIT) throw new Error('Preview skipped: image exceeds 5 MiB');
    const { buffer, bytesRead } = await handle.read({ buffer: Buffer.alloc(stat.size + 1), position: 0 });
    if (bytesRead > stat.size) throw new Error('Image changed while loading; paste again');
    return { data: buffer.subarray(0, bytesRead).toString('base64'), mimeType: mimeTypes[path.extname(file).slice(1).toLowerCase()] };
  } finally { await handle.close(); }
}
