import { expect, it } from 'vitest';
import { mergeSelectedLines } from '../src/selection-ocr';
import type { Line } from '../src/passage';

it('adds missed lines without duplicating existing lines or changing their indices', () => {
  const existing: Line = { text: 'Existing line', conf: .9, box: [.2, .3, .8, .33], block: 2 };
  const lines = [existing];
  mergeSelectedLines(lines, [
    { text: 'A missed line', conf: .8, box: [.2, .25, .8, .28] },
    { text: 'Existing line', conf: .9, box: [.21, .301, .79, .331] },
  ], 2);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe(existing);
  expect(lines[1].text).toBe('A missed line');
  expect(lines[1].block).toBe(2);
});
