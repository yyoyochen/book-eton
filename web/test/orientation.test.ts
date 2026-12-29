import { expect, it } from 'vitest';
import { portraitTurns } from '../src/pipeline';

it('keeps portrait photos upright and tries both directions for landscape captures', () => {
  expect(portraitTurns(1200, 1600)).toEqual([0]);
  expect(portraitTurns(1600, 1200)).toEqual([1, 3]);
  expect(portraitTurns(1200, 1200)).toEqual([0]);
});
