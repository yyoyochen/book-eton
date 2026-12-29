import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import type { Line } from '../src/passage';
import { pairOneToOne, readingErrors, substringDistance, suspiciousReasons } from './text-metrics';

const line = (text: string, n: number): Line => ({ text, conf: 1, box: [0.1, 0.1 * n, 0.9, 0.1 * n + 0.05] });

describe('text scoring', () => {
  it('counts only edits inside the best-matching span', () => {
    expect(substringDistance('cat', 'the cat sat')).toBe(0);
    expect(substringDistance('cat', 'the cot sat')).toBe(1);
    expect(substringDistance('cat', '')).toBe(3);
  });

  it('rejoins end-of-line hyphens and ignores quote and dash styles', () => {
    const lines = [line('Before it. A “quiet” exam-', 1), line('ple of this—here. After it.', 2)];
    const { cer, wer } = readingErrors('A "quiet" example of this-here.', lines);
    expect(cer.rate).toBe(0);
    expect(wer.rate).toBe(0);
  });

  it('reports one wrong word as one word error', () => {
    const { wer } = readingErrors('one two three four', [line('zero one two tree four five', 1)]);
    expect(wer.edits).toBe(1);
    expect(wer.length).toBe(4);
  });

  it('never gives two targets the same truth', () => {
    // both targets look most like truth 0; only one may have it
    expect(pairOneToOne([[0.9, 0.8], [0.1, 0.2]], 2, 2)).toEqual([0, 1]);
    expect(pairOneToOne([[0.2], [0.9]], 2, 1)).toEqual([null, 0]);
    expect(pairOneToOne([[0, 0], [0, 0]], 2, 2)).toEqual([0, 1]);
  });

  it('flags a dash read as a hyphen and leaves clean text alone', () => {
    expect(suspiciousReasons('It was offered-as shown.')).toEqual(['dash-read-as-hyphen']);
    expect(suspiciousReasons('A well-known, built-in idea.')).toEqual([]);
  });

  it.skipIf(!existsSync('/usr/share/dict/words'))('flags two words run together', () => {
    expect(suspiciousReasons('The gardenwindow was open.')).toEqual(['two-words-joined']);
  });
});
