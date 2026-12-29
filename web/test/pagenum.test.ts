import { describe, expect, it } from 'vitest';
import { bestNumber, columnAt, headNumber, numberSpots, pageIdPart, pageKey, parsePage, rereadRoman, romanPage, romanValue, toRoman, type Candidate } from '../src/pagenum';
import { woody } from '../src/pipeline';
import type { Line } from '../src/passage';

const line = (y: number, words: string[]): Line => ({
  text: words.join(' '), conf: 0.9, box: [0.1, y, 0.9, y + 0.02],
  words: words.map((t, i) => ({ text: t, conf: 90, box: [0.1 + i * 0.1, y, 0.1 + i * 0.1 + 0.05, y + 0.02] as [number, number, number, number] })),
});
const img = { data: new Uint8ClampedArray(4 * 4 * 4).fill(255), width: 4, height: 4 };
const cand = (seen: string | undefined, where: Candidate['where']): Candidate => ({ img, seen, where });

describe('roman numerals', () => {
  it('reads well-formed numerals only', () => {
    expect(romanValue('xli')).toBe(41);
    expect(romanValue('XIV')).toBe(14);
    expect(romanValue('iiii')).toBeNull();
    expect(romanValue('mix')).toBe(1009);
    expect(romanValue('lix')).toBe(59);
    expect(romanValue('ixl')).toBeNull();
    expect(toRoman(41)).toBe('xli');
  });
  it('parses what is typed in the page box', () => {
    expect(parsePage('224')).toBe(224);
    expect(parsePage(' XLI ')).toBe('xli');
    expect(parsePage('0')).toBeNull();
    expect(parsePage('abc')).toBeNull();
  });
  it('sorts front matter first and names ids', () => {
    expect([12, 'xli', null, 'v', 3].sort((a, b) => pageKey(a) - pageKey(b))).toEqual(['v', 'xli', 3, 12, null]);
    expect(pageIdPart(34)).toBe('034');
    expect(pageIdPart('xli')).toBe('xli');
    expect(pageIdPart(null)).toBe('XXX');
  });
  it('finds a lowercase numeral at the end of a running head, not a chapter heading', () => {
    expect(romanPage([line(0.01, ['PROLOGUE', 'xli']), line(0.05, ['deserve', 'some', 'attention,'])])).toBe('xli');
    expect(romanPage([line(0.01, ['CHAPTER', 'XI']), line(0.05, ['Body', 'text', 'here.'])])).toBeNull();
  });
});

describe('page number spots', () => {
  it('checks both ends of the top two and bottom two lines, skipping real words', () => {
    const lines = [line(0.01, ['14', 'SOLON’S', 'WARNING']), line(0.05, ['the', 'shoes', 'of']), line(0.5, ['middle', 'line']),
      line(0.9, ['last', 'body', 'line.']), line(0.95, ['-—.'])];
    const seen = numberSpots(lines).map((s) => `${s.where}:${s.seen}`);
    expect(seen).toContain('top:14');
    expect(seen).toContain('bottom:-—.');
    expect(seen).not.toContain('top:SOLON’S');
    expect(seen.some((s) => s.includes('middle'))).toBe(false);
  });
});

describe('choosing the number', () => {
  const reads = (m: Record<string, [string, number]>) => async (i: typeof img & { tag?: string }) => m[(i as any).tag] ?? ['', 0];
  it('trusts a line end the main read also saw, over a lone margin read', async () => {
    const a = { ...cand('34', 'top'), img: { ...img } }; const b = { ...cand(undefined, 'side'), img: { ...img } };
    const order = [a, b];
    let k = 0;
    const digits = async () => [{ text: '34', conf: 70 }, { text: '34', conf: 70 }, { text: '54', conf: 95 }, { text: '54', conf: 95 }][k++];
    expect(await bestNumber(order, digits)).toBe(34);
  });
  it('ignores unsure margin reads and falls back to a roman numeral', async () => {
    const digits = async () => ({ text: '11', conf: 70 });
    expect(await bestNumber([cand(undefined, 'side')], digits, 'xli')).toBe('xli');
    expect(await bestNumber([cand(undefined, 'side')], digits)).toBeNull();
  });
  it('takes a less sure digit read where the main read also saw digits', async () => {
    const digits = async () => ({ text: '261', conf: 54 });
    expect(await bestNumber([cand('54', 'top')], digits)).toBe(261);
    expect(await bestNumber([cand('POSTSCRIPT', 'top')], digits)).toBeNull();
  });
  void reads;
});

describe('a doubtful second read', () => {
  const img = { data: new Uint8ClampedArray(80 * 40 * 4).fill(255), width: 80, height: 40 };
  const reader = (text: string, conf: number) => async () => ({ text, conf });
  it('keeps the digit or letter the second read lost', async () => {
    expect(await bestNumber([{ img, seen: '14', where: 'top' }], reader('4', 85))).toBe(14);
    expect(await rereadRoman(img, { seen: 'xli', box: [.2, .2, .8, .8] }, reader('li', 59))).toBe('xli');
  });
  it('leaves the page blank over a guess', async () => {
    expect(await bestNumber([{ img, where: 'side' }], reader('1', 94))).toBeNull();
    expect(await rereadRoman(img, { seen: 'xi', box: [.2, .2, .8, .8] }, reader('li', 59))).toBeNull();
  });
});

describe('headNumber and columnAt', () => {
  const line = (text: string, box: [number, number, number, number], conf = 1): Line => {
    const ws = text.split(' '), step = (box[2] - box[0]) / ws.length;
    return { text, conf, box, words: ws.map((w, i) => ({ text: w, conf, box: [box[0] + i * step, box[1], box[0] + (i + 1) * step, box[3]] })) } as Line;
  };
  const body = Array.from({ length: 6 }, (_, i) => line('some ordinary words that fill a line of the page', [0.3, 0.2 + i * 0.05, 0.8, 0.23 + i * 0.05]));
  const col: [number, number] = [0.3, 0.8], tall: [number, number] = [0.2, 0.48];
  it('takes the number beside a running head, whatever separates them', () => {
    expect(headNumber([...body, line('80 | BUILD', [0.3, 0.1, 0.42, 0.12])], col, tall)?.n).toBe(80);
    expect(headNumber([...body, line('A LONG RUNNING HEAD 201', [0.35, 0.1, 0.8, 0.12])], col, tall)?.n).toBe(201);
    expect(headNumber([...body, line('45', [0.78, 0.1, 0.8, 0.12])], col, tall)?.n).toBe(45);
  });
  it('leaves out numbers in sentences, on the facing page and stray digits', () => {
    expect(headNumber([line('and it happened again in the year 1987', [0.3, 0.15, 0.8, 0.18])], col, tall)).toBeNull();
    expect(headNumber([line('44', [0.02, 0.1, 0.05, 0.12])], col, tall)).toBeNull();
    expect(headNumber([line('9', [0.7, 0.1, 0.72, 0.12], 0.84)], col, tall)).toBeNull();
  });
  it('finds the column a tab points into, not the facing page', () => {
    const facing = Array.from({ length: 6 }, (_, i) => line('words from the facing page here', [0, 0.02 + i * 0.05, 0.26, 0.05 + i * 0.05]));
    const at = columnAt([...facing, ...body], [0.78, 0.31])!;
    expect(at.col[0]).toBeCloseTo(0.3); expect(at.body[0]).toBeCloseTo(0.2);
  });
  it('does not take a wooden table for a tab', () => {
    expect(woody('#805629')).toBe(true);
    for (const tab of ['#dc4d96', '#7ab648', '#2b8fc4', '#e8c22e', '#e07b2a']) expect(woody(tab)).toBe(false);
  });
});
