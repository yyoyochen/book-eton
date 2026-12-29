// One zip with all saved data: books.jsonl, passages.jsonl in the
// quotes-library schema, and the page photos. Shared through the phone's
// share sheet, or downloaded where there is none.
import { zipSync, strToU8 } from 'fflate';
import { db, type Book, type Passage } from './db';
import { addBackup } from './backup';
import { ownData } from './example-books';

/** Local wall-clock date/time (the phone's own time zone, not UTC). */
export function localStamp(iso: string | Date = new Date()) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}${p(d.getMinutes())}` };
}

export function quoteRecord(p: Passage, b: Book) {
  return {
    id: p.id,
    book: { title: b.title, author: b.author, slug: b.slug, isbn13: b.isbn13 },
    page: p.page,
    section: null,
    quote: p.quote,
    flag: {
      type: p.flagType === 'tapped' ? 'rect-overlay' : p.flagType,
      points_at: p.pointsAt,
      count_on_page: p.countOnPage,
      color: p.colour,
    },
    confidence: Math.round(p.confidence * 100) / 100,
    span_rationale: p.rationale,
    alternatives: [],
    photo: `photos/${p.photoId}.jpg`,
    status: 'proposed',
    extracted: localStamp(p.savedAt).date,
    source: 'flagscan',
    ...(p.capture ? { capture: p.capture } : {}),
  };
}

export function bookRecord(b: Book) {
  return { isbn: b.isbn13, title: b.title, author: b.author, scanned: localStamp(b.scannedAt).date, lookup: b.source, tags: b.tags,
    publisher: b.publisher, page_count: b.pageCount, dimensions_mm: b.dims, format: b.format, summary: b.summary };
}

export async function buildExport(): Promise<File | null> {
  const d = await db();
  const { books, passages } = ownData(await d.getAll('books'), await d.getAll('passages'));

  if (!passages.length && !books.length) return null;
  const byIsbn = new Map(books.map((b) => [b.isbn13, b]));
  const files: Record<string, Uint8Array> = {
    'books.jsonl': strToU8(books.map((b) => JSON.stringify(bookRecord(b))).join('\n') + (books.length ? '\n' : '')),
    'passages.jsonl': strToU8(passages.map((p) => JSON.stringify(quoteRecord(p, byIsbn.get(p.isbn13)!))).join('\n') + (passages.length ? '\n' : '')),
  };
  const photoIds = [...new Set(passages.map((p) => p.photoId))];
  for (const id of photoIds) {
    const ph = await d.get('photos', id);
    if (ph) files[`photos/${id}.jpg`] = new Uint8Array(await ph.blob.arrayBuffer());
  }
  if (__PUBLIC__) await addBackup(files, books, passages);
  const zip = zipSync(files, { level: 0 });          // JPEGs don't compress further
  const now = localStamp();
  const stamp = `${now.date.replace(/-/g, '')}-${now.time}`;
  const file = new File([zip], `${__PUBLIC__ ? 'eton-backup' : 'flagscan'}-${stamp}.zip`, { type: 'application/zip' });
  return file;
}

/** Share sheet when the phone can share files; otherwise a download. */
export async function deliver(file: File): Promise<boolean> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
