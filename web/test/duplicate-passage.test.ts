import { expect, it } from 'vitest';
import { findSimilarPassage, passageSimilarity } from '../src/duplicate-passage';

it('matches OCR changes and ignores punctuation and case', () => {
  const original = 'The best way to learn is to read every day and ask questions.';
  expect(passageSimilarity(original, 'the best way to learn is to read each day, and ask questions')).toBeGreaterThanOrEqual(.8);
  expect(findSimilarPassage(original, [{ quote: 'The best way to learn is to read each day and ask questions' }])).toBeDefined();
  expect(findSimilarPassage(original, [{ quote: 'There are many ways to teach children how to ask better questions' }])).toBeUndefined();
});

it('compares Chinese passages and avoids loose matches for short quotes', () => {
  expect(passageSimilarity('這是一本很值得閱讀的好書', '這是一本非常值得閱讀的好書')).toBeGreaterThanOrEqual(.8);
  expect(passageSimilarity('hello world', 'hello there')).toBe(0);
  expect(passageSimilarity('hello world!', 'Hello world')).toBe(1);
});
