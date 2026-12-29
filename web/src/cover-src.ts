import type { Book } from './db';

// One address per book, replaced only when its front photo changes: records are read afresh on every
// screen, and a new address each time would leak and make the cover flash.
const urls = new Map<string, { key: string; url: string }>();

/** The cover to show: the owner's own front photo first, then the one found online. */
export function coverSrc(b: Pick<Book, 'isbn13' | 'cover' | 'coverPhotos'>): string | undefined {
  const photo = b.coverPhotos?.front, had = urls.get(b.isbn13);
  if (!photo) return b.cover;
  const key = `${photo.size} ${photo.type}`;
  if (had?.key === key) return had.url;
  if (had) URL.revokeObjectURL(had.url);
  const url = URL.createObjectURL(photo);
  urls.set(b.isbn13, { key, url });
  return url;
}
