// The public build's way to keep data safe: the export ZIP also carries backup.json with the full records,
// and that ZIP can be put back on this or another phone. Restoring only adds what is missing.
import { strFromU8, strToU8, unzipSync } from 'fflate';
import { db, type Book, type Passage, type Photo } from './db';

const FACES = ['front', 'spine', 'back'] as const;
const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const jpeg = (data: Uint8Array) => new Blob([data as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });

/** Adds backup.json, the original page photos and the owner's cover photos to the files of an export. */
export async function addBackup(files: Record<string, Uint8Array>, books: Book[], passages: Passage[]) {
  const d = await db();
  const covers: { isbn13: string; face: typeof FACES[number]; file: string }[] = [];
  for (const b of books) for (const face of FACES) {
    const blob = b.coverPhotos?.[face];
    if (!blob) continue;
    const file = `covers/${b.isbn13}-${face}.jpg`;
    files[file] = await bytes(blob);
    covers.push({ isbn13: b.isbn13, face, file });
  }
  const photos: { id: string; isbn13: string; page: Photo['page']; original: boolean }[] = [];
  for (const p of await d.getAll('photos')) {
    files[`photos/${p.id}.jpg`] ??= await bytes(p.blob);
    if (p.originalBlob) files[`photos/${p.id}.original.jpg`] = await bytes(p.originalBlob);
    photos.push({ id: p.id, isbn13: p.isbn13, page: p.page, original: !!p.originalBlob });
  }
  files['backup.json'] = strToU8(JSON.stringify({
    format: 'eton-backup', version: 1, books: books.map(({ coverPhotos: _, ...b }) => b), passages, photos, covers,
  }));
}

const text = (v: unknown) => typeof v === 'string' && v.length > 0;

/** A backup file is untrusted input: keep only records with the fields the app relies on. */
export function readBackup(zip: Uint8Array) {
  const files = unzipSync(zip);
  if (!files['backup.json']) throw new Error('Not a backup');
  const data = JSON.parse(strFromU8(files['backup.json']));
  if (data?.format !== 'eton-backup' || data.version !== 1) throw new Error('Not a backup');
  const list = (v: unknown): any[] => Array.isArray(v) ? v : [];

  const books: Book[] = list(data.books).filter((b) => text(b?.isbn13) && text(b.title)).map((b) => ({
    ...b, author: String(b.author ?? ''), slug: String(b.slug ?? b.isbn13), lang: b.lang === 'chi_tra' ? 'chi_tra' : 'eng',
    scannedAt: String(b.scannedAt ?? ''), tags: Array.isArray(b.tags) ? b.tags.filter(text) : undefined,
    cover: typeof b.cover === 'string' && /^https:\/\//.test(b.cover) ? b.cover : undefined,
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : undefined,
  }));
  for (const c of list(data.covers)) {
    const book = books.find((b) => b.isbn13 === c?.isbn13);
    if (book && FACES.includes(c.face) && files[c.file]) book.coverPhotos = { ...book.coverPhotos, [c.face as 'front']: jpeg(files[c.file]) };
  }
  const passages: Passage[] = list(data.passages).filter((p) => text(p?.id) && text(p.isbn13) && text(p.quote)).map((p) => ({
    ...p, savedAt: String(p.savedAt ?? ''), photoId: String(p.photoId ?? ''),
    colour: p.colour && /^#[0-9a-f]{3,8}$/i.test(p.colour.hex) ? { hex: p.colour.hex, name: String(p.colour.name ?? '') } : null,
  }));
  const photos: Photo[] = list(data.photos).filter((p) => text(p?.id) && files[`photos/${p.id}.jpg`]).map((p) => ({
    id: p.id, isbn13: String(p.isbn13 ?? ''), page: p.page ?? null, exported: false,
    blob: jpeg(files[`photos/${p.id}.jpg`]),
    ...(p.original && files[`photos/${p.id}.original.jpg`] ? { originalBlob: jpeg(files[`photos/${p.id}.original.jpg`]) } : {}),
  }));
  return { books, passages, photos };
}

export async function restoreBackup(file: Blob): Promise<{ books: number; quotes: number }> {
  const backup = readBackup(await bytes(file));
  const tx = (await db()).transaction(['books', 'passages', 'photos'], 'readwrite');
  let books = 0, quotes = 0;
  for (const b of backup.books) if (!await tx.objectStore('books').get(b.isbn13)) { await tx.objectStore('books').put(b); books++; }
  for (const p of backup.passages) if (!await tx.objectStore('passages').get(p.id)) { await tx.objectStore('passages').put(p); quotes++; }
  for (const p of backup.photos) if (!await tx.objectStore('photos').get(p.id)) await tx.objectStore('photos').put(p);
  await tx.done;
  return { books, quotes };
}
