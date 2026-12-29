// Undo after deleting a quote must put back everything the delete removed.
import { describe, expect, it, vi } from 'vitest';

// Just enough of idb, in memory (there is no IndexedDB in Node).
vi.mock('idb', () => {
  const stores: Record<string, Map<string, any>> = { books: new Map(), passages: new Map(), photos: new Map() };
  const keyOf = (name: string, value: any) => (name === 'books' ? value.isbn13 : value.id);
  const store = (name: string) => ({
    get: async (key: string) => stores[name].get(key),
    put: async (value: any) => { stores[name].set(keyOf(name, value), value); },
  });
  return {
    openDB: async () => ({
      get: (name: string, key: string) => store(name).get(key),
      put: (name: string, value: any) => store(name).put(value),
      getAll: async (name: string) => [...stores[name].values()],
      delete: async (name: string, key: string) => { stores[name].delete(key); },
      transaction: () => ({ objectStore: store, done: Promise.resolve() }),
    }),
  };
});

const { deletePassage, getPassage, getPhoto, putPhoto, restorePassage, savePassage } = await import('../src/db');
import type { Passage, Photo } from '../src/db';

const passage = (id: string, photoId: string): Passage => ({
  id, isbn13: '9780000000000', page: 12, quote: 'A quote', favorite: true, pointsAt: 'A quote', flagType: 'tapped',
  colour: null, countOnPage: 1, confidence: 0.9, rationale: 'test', photoId, savedAt: '2026-01-01T00:00:00.000Z', exported: true,
});
const photo = (id: string): Photo => ({ id, isbn13: '9780000000000', page: 12, blob: new Blob(['x']), exported: true });

describe('undo delete', () => {
  it('restores the passage and the page photo that went with it', async () => {
    await putPhoto(photo('ph1'));
    await savePassage(passage('a', 'ph1'));
    const removed = await deletePassage('a');
    expect(await getPassage('a')).toBeUndefined();
    expect(await getPhoto('ph1')).toBeUndefined();

    expect(await restorePassage(removed!)).toBe(true);
    expect(await getPassage('a')).toEqual(passage('a', 'ph1'));
    expect(await getPhoto('ph1')).toEqual(photo('ph1'));
  });

  it('leaves a shared photo in place', async () => {
    await putPhoto(photo('ph2'));
    await savePassage(passage('b', 'ph2'));
    await savePassage(passage('c', 'ph2'));
    const removed = await deletePassage('b');
    expect(removed!.photo).toBeUndefined();
    expect(await getPhoto('ph2')).toBeDefined();
    await restorePassage(removed!);
    expect(await getPassage('b')).toEqual(passage('b', 'ph2'));
  });

  it('does not overwrite a newer passage that reused the id', async () => {
    await savePassage(passage('d', 'ph3'));
    const removed = await deletePassage('d');
    const newer = { ...passage('d', 'ph4'), quote: 'Newer' };
    await savePassage(newer);
    expect(await restorePassage(removed!)).toBe(false);
    expect(await getPassage('d')).toEqual(newer);
  });
});
