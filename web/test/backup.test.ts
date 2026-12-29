import { expect, test } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { readBackup } from '../src/backup';

const zip = (data: unknown, extra: Record<string, Uint8Array> = {}) =>
  zipSync({ 'backup.json': strToU8(JSON.stringify(data)), ...extra });

test('a file that is not an Eton backup is refused', () => {
  expect(() => readBackup(zipSync({ 'notes.txt': strToU8('hi') }))).toThrow();
  expect(() => readBackup(zip({ format: 'other', version: 1 }))).toThrow();
});

test('unsafe or incomplete records from a backup file are dropped or cleaned', () => {
  const out = readBackup(zip({
    format: 'eton-backup', version: 1,
    books: [{ isbn13: '1', title: 'T', cover: 'javascript:alert(1)', color: 'red' }, { title: 'no isbn' }],
    passages: [{ id: 'a', isbn13: '1', quote: 'q', colour: { hex: 'red;background:url(x)', name: 'n' } }, { id: 'b' }],
    photos: [{ id: 'missing', isbn13: '1' }, { id: 'p', isbn13: '1' }],
  }, { 'photos/p.jpg': strToU8('x') }));
  expect(out.books).toHaveLength(1);
  expect(out.books[0].cover).toBeUndefined();
  expect(out.books[0].color).toBeUndefined();
  expect(out.passages).toHaveLength(1);
  expect(out.passages[0].colour).toBeNull();
  expect(out.photos.map((p) => p.id)).toEqual(['p']);
});
