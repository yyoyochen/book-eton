import { expect, test, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildExport } from '../src/export';
import { autoSync } from '../src/sync';

vi.mock('../src/preferences', () => ({ prefs: { autoSync: false } }));
vi.mock('../src/db', () => ({
  db: async () => ({
    getAll: async (store: string) => store === 'books'
      ? [{ isbn13: '1', tags: ['Design', '歷史'], scannedAt: '2026-01-01', exported: true }, { isbn13: '2', scannedAt: '2026-01-02', exported: false }]
      : [true, false].map((exported, id) => ({
        id: String(id), isbn13: '1', quote: 'Sample ' + id, photoId: 'shared', savedAt: '2026-01-01', exported,
      })),
    get: async () => ({ blob: new Blob(['sample photo']) }),
  }),
}));

test('full ZIP keeps synced and pending data and includes a shared page once without writing to storage', async () => {
  const file = await buildExport();
  const files = unzipSync(new Uint8Array(await file!.arrayBuffer()));
  expect(Object.keys(files).sort()).toEqual(['books.jsonl', 'passages.jsonl', 'photos/shared.jpg']);
  const rows = (name: string) => strFromU8(files[name]).trim().split('\n').map(line => JSON.parse(line));
  expect(rows('books.jsonl').map(b => b.isbn)).toEqual(['1', '2']);
  expect(rows('books.jsonl')[0].tags).toEqual(['Design', '歷史']);
  expect(rows('passages.jsonl').map(p => p.quote)).toEqual(['Sample 0', 'Sample 1']);
  expect(strFromU8(files['photos/shared.jpg'])).toBe('sample photo');
});

test('automatic sync does not contact the Mac when turned off', () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
  try {
    expect(autoSync()).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});

test('scan preview resumes audio, plays one scan tone and closes after playback', async () => {
  const tone = {
    frequency: { value: 0 }, connect: vi.fn().mockReturnThis(), start: vi.fn(),
    stop: vi.fn(), onended: () => {},
  };
  const close = vi.fn().mockResolvedValue(undefined);
  class PreviewAudio {
    state = 'suspended';
    currentTime = 0;
    async resume() { this.state = 'running'; }
    createOscillator() { return tone; }
    createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
    close = close;
  }
  vi.stubGlobal('window', { AudioContext: PreviewAudio });
  try {
    const { previewScanSound } = await import('../src/scan-sound');
    const playback = previewScanSound();
    await Promise.resolve();
    expect(tone.frequency.value).toBe(2400);
    expect(tone.start).toHaveBeenCalledTimes(1);
    expect(tone.stop).toHaveBeenCalledWith(0.13);
    expect(close).not.toHaveBeenCalled();
    tone.onended();
    await playback;
    expect(close).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});
