import { expect, test } from 'vitest';
import { coverSrc } from '../src/cover-src';

const cover = 'https://covers.openlibrary.org/b/id/1-L.jpg';
const photo = (text: string) => new Blob([text], { type: 'image/jpeg' });

test('the owner\'s front photo wins over the online cover', () => {
  expect(coverSrc({ isbn13: '1', cover })).toBe(cover);
  expect(coverSrc({ isbn13: '1' })).toBeUndefined();
  expect(coverSrc({ isbn13: '1', cover, coverPhotos: { back: photo('b') } })).toBe(cover);
  expect(coverSrc({ isbn13: '1', cover, coverPhotos: { front: photo('a') } })).toMatch(/^blob:/);
});
test('the address is kept until the photo changes', () => {
  const first = coverSrc({ isbn13: '2', coverPhotos: { front: photo('one') } });
  expect(coverSrc({ isbn13: '2', coverPhotos: { front: photo('one') } })).toBe(first);
  expect(coverSrc({ isbn13: '2', coverPhotos: { front: photo('another') } })).not.toBe(first);
});
