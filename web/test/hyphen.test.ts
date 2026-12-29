import { expect, test } from 'vitest';
import { keepsHyphen, propose, spanText, type Line } from '../src/passage';

const line = (text: string, i: number, x1 = .9): Line => ({ text, conf: 1, box: [.1, .1 + i * .03, x1, .12 + i * .03] });

test('a compound split at a line end keeps its hyphen when the page shows it is one', () => {
  const lines = [line('A blue-green light met the blue-', 0), line('grey sea and the moun-', 1), line('tains behind it.', 2)];
  expect(spanText(lines, [0, 1, 2], [0, 0], [2, 2])).toBe('A blue-green light met the blue-grey sea and the mountains behind it.');
});
test('common compounds and longer chains', () => {
  expect(keepsHyphen('well-', 'known')).toBe(true);
  expect(keepsHyphen('self-', 'control')).toBe(true);
  expect(keepsHyphen('self-', 'ish')).toBe(false);
  expect(keepsHyphen('state-of-', 'the')).toBe(true);
  expect(keepsHyphen('moun-', 'tains')).toBe(false);
});
test('a proposal never stops in the middle of a split word', () => {
  const lines = [line('One full line of text that runs right to the edge.', 0), line('Now a second one is told in a way that aims at uncov-', 1, .8),
    line('ering a trick, and it works.', 2, .5), line('Another paragraph starts here and goes on for a while.', 3)];
  expect(propose(lines, 1)!.text.endsWith('uncov-')).toBe(false);
});
