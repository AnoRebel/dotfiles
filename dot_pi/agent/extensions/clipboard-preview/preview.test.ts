import { test, expect, afterEach } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { clipboardImages, loadPreview } from './preview.ts';

const files: string[] = [];
afterEach(() => { for (const file of files.splice(0)) fs.rmSync(file, { force: true }); });
function imageFile() {
  const file = path.join(os.tmpdir(), `pi-clipboard-${crypto.randomUUID()}.png`);
  files.push(file);
  fs.writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=', 'base64'));
  return file;
}

test('preview only recognizes exact Pi clipboard image paths and retains the latest unique path', () => {
  const first = imageFile(), second = imageFile();
  expect(clipboardImages(`Look at ${first}\n${second}\n${first}`)).toEqual([second, first]);
  expect(clipboardImages(`@${second}`)).toEqual([second]);
  expect(clipboardImages(`${first}.bak /private${first} /tmp/not-a-clipboard.png`)).toEqual([]);
  expect(clipboardImages('Prompt without images')).toEqual([]);
});

test('preview reads a small local image without modifying it', async () => {
  const file = imageFile();
  const before = fs.readFileSync(file);
  const result = await loadPreview(file);
  expect(result.mimeType).toBe('image/png');
  expect(Buffer.from(result.data, 'base64')).toEqual(before);
  expect(fs.readFileSync(file)).toEqual(before);
});

test('preview refuses symlinks, oversized files and non-clipboard paths', async () => {
  const file = imageFile();
  const link = path.join(os.tmpdir(), `pi-clipboard-${crypto.randomUUID()}.png`);
  files.push(link);
  fs.symlinkSync(file, link);
  await expect(loadPreview(link)).rejects.toThrow();
  fs.truncateSync(file, 5 * 1024 * 1024 + 1);
  await expect(loadPreview(file)).rejects.toThrow('5 MiB');
  await expect(loadPreview('/etc/passwd')).rejects.toThrow();
});
