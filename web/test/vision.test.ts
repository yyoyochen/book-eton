import { describe, expect, it } from 'vitest';
import { linesFromVision } from '../src/pipeline';

const line = (text: string, box: number[], first: number[]) => ({
  text, conf: 1, box, first, words: text.split(' ').map((w) => ({ text: w, conf: 1, box })),
});

describe('linesFromVision', () => {
  it('keeps an upright line with its words', () => {
    const [l] = linesFromVision([line('the share of randomness', [0.1, 0.2, 0.6, 0.23], [0.12, 0.215])]);
    expect(l.conf).toBe(1);
    expect(l.words!.map((w) => w.text)).toEqual(['the', 'share', 'of', 'randomness']);
    expect(l.box).toEqual([0.1, 0.2, 0.6, 0.23]);
  });
  it('zeroes a line read upside-down (its first word sits at the right end)', () => {
    const [l] = linesFromVision([line('the share of randomness', [0.1, 0.2, 0.6, 0.23], [0.58, 0.215])]);
    expect(l.conf).toBe(0);
  });
  it('zeroes sideways text (taller than wide) so the other turn of the page wins', () => {
    const [l] = linesFromVision([line('the share of randomness', [0.4, 0.1, 0.43, 0.7], [0.415, 0.12])]);
    expect(l.conf).toBe(0);
  });
  it('skips empty lines and tolerates no input', () => {
    expect(linesFromVision([{ text: '  ', box: [0, 0, 1, 1] }])).toEqual([]);
    expect(linesFromVision(null)).toEqual([]);
  });
});
